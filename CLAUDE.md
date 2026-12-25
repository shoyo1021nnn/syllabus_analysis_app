# CLAUDE.md

Syllabus Analysis App：卒業研究「シラバスからのLLMスキル抽出・大学間比較・学習支援」の分析結果を提示する Web アプリ。
大学・学部・学科のカリキュラムを 24 次元スキルベクトルで可視化・比較し、画面の文脈に連動した AI アシスタントと対話できる。

## 最重要ルール

1. **Next.js 16 は学習データと API・規約が異なる。** Next.js 関連のコードを書く前に `node_modules/next/dist/docs/` の該当ガイドを読み、非推奨の警告に従うこと。Vercel AI SDK（`ai` v7 / `@ai-sdk/react`）も、`node_modules` 内の型定義で現行 API を確認してから使う。
2. **卒業論文の分析結果を変えないこと。** `src/lib/vectorUtils.ts` の計算式（正規化、類似度、スキル補完、ベスト・ペア、貪欲法、個人プロファイル、科目推薦）と、各ページの既定パラメータ（L1 正規化固定、理想値 3.0 など）は、明示的な指示がない限り変更しない。計算結果に影響しうる変更をした場合は必ず報告する。
3. **日英両対応を崩さないこと。** UI 文字列はハードコードせず、`src/locales/ja.ts` と `src/locales/en.ts` の両方にキーを追加して `t('key', '日本語フォールバック')` で表示する。
4. `AGENTS.md` の `<!-- BEGIN:nextjs-agent-rules -->` 〜 `<!-- END:nextjs-agent-rules -->` ブロックは `next dev` が自動生成するため編集しない。

## コマンド

```bash
npm run dev     # 開発サーバー (http://localhost:3000)
npm run build   # 本番ビルド（変更後は必ず通ることを確認）
npm run lint    # ESLint
npm test        # 計算と照合の自動テスト（Vitest。1回実行して終わる）
```

変更後は最低限 `npm test`、`npm run lint`（0 errors / 0 warnings を維持）、`npm run build` を実行する。

- テストの対象は `src/lib/vectorUtils.ts` の計算、`src/lib/universityVectors.ts` の大学の値、`src/lib/skillRatio.ts` の差の順位、`src/lib/unitResolver.ts` の照合、`src/lib/useAnalysisUnits.ts` の URL の指定を適用するかの判断だけ（`src/lib/__tests__/`）。画面、`/api/chat`、PDF 取り込みのテストはない。Supabase と OpenAI には接続せず、`.env.local` も読まない。
- テストが失敗したときは、期待値を今の出力に合わせて直さない。期待値は手計算か下の「計算ロジックの要点」から求めたもので、失敗は計算が変わったことを示す。
- Windows で全テストが `Cannot read properties of undefined (reading 'config')` で失敗するときは、作業フォルダのドライブ文字が小文字（`c:\`）になっている。`cd C:\...` と大文字で開き直して実行する（Vitest が2つのパスで読み込まれるため）。

## 環境変数（`.env.local`）

| 変数 | 用途 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase の URL（末尾の `/rest/v1` は `src/lib/supabase.ts` で自動除去） |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase の anon キー |
| `OPENAI_API_KEY` | `/api/chat` が使用（`@ai-sdk/openai` が自動で読み込む） |
| `CHAT_RATE_LIMIT_MAX` | `/api/chat` のレート制限：ウィンドウ内に許可する IP ごとのリクエスト数（既定 20、超過時 429） |
| `CHAT_RATE_LIMIT_WINDOW_SEC` | `/api/chat` のレート制限：ウィンドウの長さ（秒、既定 60） |
| `CHAT_MAX_MESSAGES` | 1 リクエストのメッセージ数上限（既定 40、超過時 400） |
| `CHAT_MAX_HISTORY` | モデルに渡す直近メッセージ数（既定 20。クライアントの `ChatContext` も直近 20 件だけ送る） |
| `CHAT_MAX_MESSAGE_CHARS` | ユーザーメッセージ 1 件の最大文字数（既定 4000。アシスタントの過去回答はその 4 倍、超過時 400） |
| `CHAT_MAX_CONTEXT_BYTES` | 画面文脈 `context` の JSON 最大バイト数（既定 32768、超過時 400） |

`CHAT_*` は `src/lib/chatGuard.ts` がサーバー側でのみ読む。レート制限はプロセスのメモリ内で数えるため Vercel では厳密に効かない（VM では Nginx の `limit_req` を併用、`docs/nginx-rate-limit.md`）。`NEXT_PUBLIC_` で始まる変数はビルド時に埋め込まれる。値を変えたら再ビルドが必要。Supabase 未設定・エラー時は、各ページがモックデータに切り替えて `DatabaseErrorBanner` を表示する。

## アーキテクチャ

- **クライアント主体の構成。** 各ページ（`"use client"`）がブラウザから Supabase へ直接クエリし、計算はすべて `src/lib/vectorUtils.ts` でクライアント側に都度実行する。
- **サーバー処理は API ルート 2 本のみ。**
  - `src/app/api/chat/route.ts`：システムプロンプト（システム仕様、24 スキル定義、画面文脈、回答フォーマット）を組み立て、`gpt-6-luna`（推論の強さは `low`。どちらもファイルの先頭の定数）でストリーミング応答する。推論の強さは、英語のレーダー比較で「最大の差」を誤ったのが `none` は 4 回中 3 回、`low` は 4 回中 1 回で、試行が少なく差は確定していないが、遅くなるのは 1〜2 秒なので `low` にした。先頭で `src/lib/chatGuard.ts` による IP 単位のレート制限（超過時 429 ＋ `Retry-After`）と入力検証（メッセージ数・文字数・context サイズ、`user` / `assistant` 以外のロール拒否。違反時 400）を行い、モデルには直近 `CHAT_MAX_HISTORY` 件だけを渡す。
  - `src/app/api/parse-grade-pdf/route.ts`：Campusmate の成績照会 PDF を unpdf で解析し、`course_skill_vectors` と照合する（講義コード完全一致 → 下 6 桁一致 → ナンバリング一致 → 科目名部分一致）。Supabase クライアントは `src/lib/supabase.ts` の共通のもの（URL 正規化あり）を使い、未設定時は解析前に 503 を返す。エラー応答は `error`（日本語、従来互換）に加えて `code`（`db_not_configured` / `no_file` / `no_text` / `no_courses` / `processing_failed`）を返し、`GradePdfImportModal` が `modal.gradePdf.apiErrors.<code>` で表示言語に変換する。
- **レイアウト。** `analytics` / `macro` / `micro` / `universities` の各 `layout.tsx` が、共通ヘッダーと `react-resizable-panels` による左 67%（分析画面）：右 33%（`AgentPanel`）の分割を持つ。新しい画面でもこの構成を維持する。
- **チャット履歴はルートで保持する。** `src/app/layout.tsx` の `ChatProvider`（`src/context/ChatContext.tsx`）が AI SDK の `Chat` インスタンスを 1 つだけ持ち、`AgentPanel` は `useChat({ chat })` で共有する。セクション layout が再マウントされても履歴は残る（メモリのみ。再読み込みで消える）。`Chat` には固定 `id` を渡すこと（省略すると構築時の `Math.random()` で Next.js 16 のプリレンダーが失敗する）。クライアントも `prepareSendMessagesRequest` で直近 20 件だけ送る。画面文脈（`AnalyticsProvider`）は従来どおり各セクション layout に置く。
- **`.or()` に値を埋め込むときは `src/lib/postgrestFilter.ts`（`ilikeContains` など）を通す。** 値をそのまま連結すると `,` `( )` を含む入力でクエリが壊れる。
- **React の state の書き方（`npm run lint` を 0 件に保つ）。** `useEffect` の中で同期的に `setState` しない。
  - 大学フィルターの state は表示ラベルではなく `src/lib/univFilter.ts` の `ALL_UNIVERSITIES` か大学名で持ち、`SearchableSelect` には `univSelectProps()` で渡す。
  - 操作に応じた state の連動（レベル変更でフィルターを戻す等）はイベントハンドラで行う。データや URL クエリから初期値を決める処理は、変化を検知してレンダー中に 1 度だけ調整する（各分析ページの `appliedInit` 参照）。
  - localStorage など外部の値は `useSyncExternalStore` で読む（`enrolledCoursesStore.ts`、`LanguageContext.tsx`）。
- **DB エラー表示。** 各ページは文言を組み立てず、`DbErrorInfo`（`src/lib/dbError.ts` のキー＋引数）を `DatabaseErrorBanner` の `error` に渡す。文言は `dbError.<key>` で表示言語に変換される。

### ルーティング

| パス | 内容 |
|---|---|
| `/` | ポータル（エージェントなし） |
| `/universities` | 大学 → 学部 → 学科の基本情報ディレクトリ |
| `/analytics` | ハブ。`/clustering`（PCA 散布図）、`/similarity`（類似度ランキング）、`/radar_chart`（レーダー比較） |
| `/macro` | ハブ。`/skill_complementation`（スキル補完検索）、`/best_pair`（ベスト・ペア検索）、`/greedy_team`（貪欲法チーム編成） |
| `/micro` | ハブ。`/portfolio`（履修・スキルポートフォリオ、PDF 取り込み）、`/recommendation`（不足スキル補完・科目推薦） |

### ディレクトリ

```
src/
  app/              ページ・レイアウト・API ルート
  components/       AgentPanel, ActionCards, MarkdownMessage, SearchableSelect, AcademicUnitInfo* など
  components/charts RadarChart, ClusterScatterPlot, SimilarityRanking, RadarLegend, DualChartExportButton
  components/micro  GradePdfImportModal
  context/          AnalyticsContext（画面文脈）, ChatContext（チャット履歴の共有）, LanguageContext（ja/en）, AcademicUnitModalContext
  lib/              vectorUtils.ts（全計算ロジック）, supabase.ts, chartExportUtils.ts（PNG 出力）,
                    courseCandidates.ts（推薦候補の全件取得）, chatGuard.ts（/api/chat の検証・レート制限）, dbError.ts,
                    univFilter.ts（大学フィルター）, enrolledCoursesStore.ts（履修リストの共通ストア）,
                    recordFields.ts（階層混在レコードの列アクセス）, postgrestFilter.ts（.or() のエスケープ）,
                    excludedUnits.ts（分析の対象にしない学科・学部）, useAnalysisUnits.ts（分析5ページの単位の切り替え・読み込み・初期の対象の選択）, fetchSkillVectors.ts（その中のデータ取得）, unitResolver.ts（URL の指定と対象の照合）, fetchUnitIndex.ts（照合に使う名前の一覧）, universityVectors.ts（大学の値の計算）, skillRatio.ts（表示用の構成比 % と、AI に渡す差の大きい順）, chartTheme.ts（グラフの文字・罫線の色。OS のダーク設定で切り替える）,
                    radarLabels.ts（画面のレーダーの軸名の折り返しと半径。PNG の保存では使わない）
  lib/__tests__/    vectorUtils.ts、universityVectors.ts、skillRatio.ts、unitResolver.ts、useAnalysisUnits.ts の自動テスト（機能ごとに分割。共通の架空データは helpers.ts）
  locales/          ja.ts, en.ts
  types/            database.ts（DB 型）, actions.ts（AI アクション型）
docs/               nginx-rate-limit.md（学内 VM の Nginx limit_req 設定例）
```

## データモデル（Supabase）

- `skill_vector_department` / `skill_vector_faculty` / `skill_vector_university`：`knowledge_vector`（A 群 12 次元）、`general_vector`（B 群 12 次元）、`subject_count`、`website_url`。`university_name` に `gpt-` を含む実験用レコードは画面側で除外する。
- `clustering_runs` / `clustering_points`：PCA と K-means は**アプリ外で事前計算**した結果。runs はシルエットスコア順位 `rank`（1〜5）、`k`、PC1/PC2 寄与率を持つ。アプリは読むだけ。
- `course_skill_vectors`：九州大学の科目単位のスキル（`a_1_…`〜`b_12_…` の 24 列。3 回抽出の合計で各 0〜9）、`knowledge_vector` / `general_vector`、`is_zero_vector`（true の科目は検索・推薦から除外）。
- 型定義は `src/types/database.ts`。スキルの定義（コードと日英名称）は `vectorUtils.ts` の `KNOWLEDGE_SKILLS` / `GENERAL_SKILLS` が唯一の正とする。

## 計算ロジックの要点（変更禁止の前提）

- 類似度ランキングとレーダーチャートは **L1 正規化（構成比 %）で固定**。
- 正規化は `applyNormalization`（`normalizeByGroup`）を通す。全 24 スキルのときは知識 12 軸と汎用 12 軸を**別々に**正規化して連結する（知識・汎用それぞれ合計 100%、24 軸の合計は 200%）。分析用リポジトリの `normalize_by_group` および事前計算済みのクラスタリングと同じ方式。12 軸のときはそのまま正規化する。
- マクロ支援の「理想ベクトル」は、全次元 3.0 の一様ベクトルを上記の方法で L1 正規化したもの（24 次元でも 12 次元でも各軸 1/12。スキルの均等さを測る基準）。
- スキル補完の `synergy` は (sim_A + 最大値結合の理想達成度) / 2。既定のアプローチは `synergy` のまま。
- **カバー率**（`calculateCoverage`。分析用リポジトリ `program_n/eval_program/coverage_metrics.py` の新しい定義と同じ。旧定義は入れない）：汎用 12 軸だけで計算する。`gap[i] = max(0, 理想[i] − 基準[i])`、`added[i] = max(0, comb[i] − 基準[i])`、カバー率 = `Σ min(gap, added) / Σ gap`（Σ gap = 0 のときは 1、誰も追加していない時点では 0）。`comb` は基準を含むチームの要素ごとの最大値で、結合した後に正規化し直さない。
- **ベスト・ペアと貪欲法の評価指標**：カバー率（既定。最大値結合に固定）とバランス度（汎用 12 軸で、今までのコサイン類似度による理想との近さ。最大値・平均値を選べる）。対象スキルの選択はなく、スコアは汎用 12 軸で計算する。バランス度のときも、表示するカバー率は常に最大値結合で計算する。専門の近さ（`sim_a` = cos(基準の A, 結合後の A)、結合後の A は常に最大値）は表示だけで順位には使わない。スキル補完にはアプローチ `coverage` と表のカバー率の列がある。
- **貪欲法**（`runMacroGreedyTeamBuild`）：既定は目標モード（目標 90%、選択肢 85 / 90 / 93 / 95%）で、人数指定モード（2〜6）もある。カバー率のときの終了条件は `coverage_metrics.py` の `greedy` と同じで、0.999 以上、目標に到達、追加が 10、改善がない（最良の候補でもカバー率が上がらない）。バランス度のときは `runGreedyTeamBuild` をそのまま使う（目標モードの追加の上限は従来どおり 8）。終了の理由（`stopReason`）を画面に表示する。大学の単位では全大学が、学部の単位では 48 学部のうち 23 学部が 90% に届かず「改善がない」で止まる。
- **カバー率の同点の規則**（`coverageTieOrder`。`coverage_metrics.py` の `tie_rule_order` と同じ）：カバー率は不足を埋めきると頭打ちになり同点が多く出るので、行の順序に左右されない規則で選ぶ。カバー率の差が 1e-12 以下なら同点とし、結合後のバランス度 `cos(comb_B, I_B)` が高い方、それでも同じ（差が 1e-12 以下）なら表示名「【大学名】 学科名」の文字コード順で小さい方（`<` で比べる。`localeCompare` は使わない）。差が 1e-12 以下の値が隣り合って連なるときは、まとめて 1 つの同点の組にする。適用するのは `runMacroGreedyTeamBuild` と `calculateMacroPairs` のカバー率のときと、スキル補完の `coverage` アプローチだけ。バランス度の計算（`runGreedyTeamBuild`、`calculateBestPairs`）とスキル補完のほかのアプローチは、従来どおり先に見つけた候補が上になる。
- **学部の除外**：学部の単位では、`src/lib/excludedUnits.ts` の `EXCLUDED_FACULTIES`（分析用 `analysis_settings.NON_DEGREE_FACULTIES` と同じ7件。全学共通の科目、教育センター、資格課程。分析用の同名の `EXCLUDED_FACULTIES` は青山スタンダード科目だけなので注意）を、マクロ支援の 3 ページ、類似度ランキング、レーダー比較の基準・候補から除き、卒論と同じ48学部にそろえる。クラスタリングは事前計算のデータなので変えない。
- **大学の値**：大学の単位では、上と同じ5ページで DB の `skill_vector_university` のベクトルと科目数を使わず、`src/lib/universityVectors.ts` の `buildUniversityVectors` が上の48学部から計算し直す（正規化前の値の、科目数で重みを付けない単純平均。科目数は合計）。卒論の大学の分析（分析用 `university_configuration.py`）と同じ値にするため。DB の大学の表は資格課程などを含む平均のままで、分析用の Notebook と大学ディレクトリの総開講科目数が使う。5ページの読み込みは必ず `src/lib/fetchSkillVectors.ts` を通す（ページから直接 `skill_vector_*` を読まない）
- **学科の除外**：学科の単位では、同じファイルの `EXCLUDED_DEPARTMENTS`（分析用 `analysis_settings.EXCLUDED_CLUSTERING_DEPARTMENTS` と同じ10件。全学・学部共通の科目、教育センター、資格課程と、九州大学の旧学科）を、上と同じ5ページの基準・候補から除き、クラスタリングと同じ133学科にそろえる。大学ディレクトリには残し、分析画面へのリンクの代わりに対象外の説明を出す（`canOpenInAnalysis`）。
- ミクロ支援の個人プロファイルは、履修科目ベクトルの単純合計（案 B）。履修リストは localStorage（キー `syllabus_enrolled_courses`）に保存し、DB には書き込まない。読み書きは必ず `src/lib/enrolledCoursesStore.ts` の `useEnrolledCourses()` を通す（各ページで localStorage を直接読まない）。
- 弱みスキルは `calculatePersonalSkillProfile` の昇順ソートの下位 4 件（同点はスキル定義順で先頭が残る）。推薦画面はこの選び方を変えず、境界と同点で表示外のスキルがあれば注記と一覧を表示するだけにしている。履修 0 件のときは推薦を計算せず、ポートフォリオへの案内を出す。
- 科目推薦の候補は `src/lib/courseCandidates.ts` が `.order('id').range()` の 1,000 件単位ページングで、フィルタ条件に合う全件（学部「すべて」で約 5,900 件）を取得し、条件ごとにモジュールスコープでキャッシュする。`.limit()` で件数を絞らないこと（評価対象が欠ける）。
- 貪欲法チーム編成の目標：画面の初期値は 0.90。`runGreedyTeamBuild` の既定値 0.95 は省略時のフォールバックで、変更しない。`topReinforcedSkills` はスキルコード（`{ code, delta }`）で持ち、表示時に `getSkillName(code, language)` で名前に変換する（カバー率のときの `delta` は埋めた不足の増分）。

## AI アシスタントの規約

- 各ページは `useAnalyticsContext().setAnalyticsContext({...})` で以下を共有する。新しいページを追加するときも同じように実装する。
  - `pageTitle`、`pagePath`
  - `primaryTarget` / `compareTarget`
  - `summaryText`
  - `details`：AI が読むための数値データ（上位スキルの % など）。順位や差のように計算が要るものは、AI に計算させず、アプリで計算して入れる（レーダーの `largestDifferences`）。分析5ページでは、基準の ID を `primaryId`、相手の ID を `compareId` の名前で入れる（プロンプトの指示と同じ名前なので、AI がボタンにそのまま使える）
  - `presetQuestions`：日英それぞれのチップ文言
- `AgentPanel` は `context` と `language` を body に付けて `/api/chat` に送る。
- `/api/chat` は回答末尾に ```` ```analysis-actions ```` 形式の JSON 配列を出力させる。`MarkdownMessage` がこれを検知して `ActionCards` として描画し、クリックで `targetPage?params` に遷移する。
- 分析5ページ（類似度、レーダー、マクロ支援の3ページ）は、クエリ（`primaryId` / `primaryDept` / `primaryUniv`、別名の `id` / `dept` / `univ`、レーダーだけ `compareId` / `compareDept` / `compareUniv`、単位の `level`）から初期の対象を選ぶ。クラスタリングはクエリを読まない。
  - 照合は `src/lib/unitResolver.ts` だけで行い、ページに書かない。ID → 学科名の完全一致 → 接頭辞（「情報工学部_」「EP 」）を除いた学科名 → 学部名（学部の単位で開く）→ 大学名だけ（大学の単位で開く）の順に探し、候補がちょうど1件のときだけ採用する。大学名があればその大学の中だけで探し、大学名がなく複数の大学が一致するときは「見つからない」とする。対象外の学科・学部（`excludedUnits.ts`）も「見つからない」になる。
  - ID と一緒に渡された名前は、別の対象の名前として実在するときだけ食い違いとみなす。一覧にない名前（英訳など）は無視して ID を使う。
  - `level=department|faculty|university` は単位を明示するクエリで、指定があれば優先する。学科名と学部名が同じ単位が18件あるので、アプリ自身のリンクは `unitLinkQuery()` で作り、必ず `level` を付ける。
  - 見つからないときは、`UnitNotFoundNotice` で名前を示し、初期の対象を表示する。別の対象を黙って開かない。レーダーの比較対象は、基準の単位の中だけで探す。
  - 指定を適用するのは、自分の画面にいる間に URL が変わったときと、ほかの画面から戻ったときの、それぞれ1回（`useAnalysisUnits.ts` の `decideUrlAction`）。戻ったときに URL に指定がなければ、利用者が選んでいた単位と対象を残す。適用する前に利用者が単位を変えたら、利用者の操作を優先する。
  - 離れた画面も裏に残り（Next.js の Activity。3画面まで）、`useSearchParams` と `usePathname` にはほかの画面の URL が入る。今のパスが自分の画面でない間は、URL を自分の指定として読まない。
- 新しい遷移先を追加するときは、`/api/chat` のプロンプト内の `targetPage` 一覧と、受け側ページのクエリ処理を両方更新する。
- システムプロンプトの 24 スキル一覧は `KNOWLEDGE_SKILLS` / `GENERAL_SKILLS` と一致させる。

## スタイル・実装の慣習

- TypeScript と React 関数コンポーネントで書く。スタイルは Tailwind CSS v4、グラフは ECharts（`echarts-for-react`）、アイコンは `lucide-react`。
- 配色：基準対象は teal `#009688`、比較・パートナーは `#e0532b`、合成・補完後は `#059669`。セクションの色は analytics が teal、macro が orange、micro が indigo。
- 表示ラベルは `【大学名】 学科名` 形式（各ページの `formatLabel`）。
- コード内のコメントは日本語でよい。

## デプロイ

- Vercel と、学内 VM（Ubuntu 24.04、Node.js 22、PM2、Nginx）の両方で動かしている。VM の更新手順は「GitHub に push → VM 上の `deploy.sh`（git pull → npm ci → Turbopack のキャッシュを削除 → build → pm2 restart）」。
- VM の Nginx では、PDF アップロードのための `client_max_body_size 20M` と、AI ストリーミングのための `proxy_buffering off` が必須。これらを前提とする変更（アップロードサイズ、ストリーミング形式）には注意する。

## コミット

- 形式は `type(scope): 日本語の説明`（例：`feat(radar): レーダーチャートの全画面表示を追加`）。type は feat / fix / refactor / docs / chore など。
- 課題や機能ごとにコミットを分ける。
- 次の変更は、作業ブランチを切らずに `main` に直接コミットして push してよい
  - Markdown のドキュメント（CLAUDE.md、README、docs/ など）だけの変更
- ただし、CLAUDE.md の「最重要ルール」「計算ロジックの要点」「コミット」など、Claude が守るルールを変えるときは、直接コミットする場合もコミットの前にユーザーに確認する（進捗や経緯の追記は確認不要）
- コード・設定・DB・計算・依存関係に関わる変更は、作業ブランチを切って PR にする（マージはユーザーが行う）。ドキュメントと一緒に変えた場合も PR にする
- 直接コミットの前に `git status` で対象のファイルだけが入っていることを確かめ、push の前に `git pull --rebase` する。force push はしない
- `main` への push で Vercel が自動でビルドし直すが、ドキュメントだけの変更ならアプリの動作は変わらない。VM には `deploy.sh` を実行するまで反映されない
