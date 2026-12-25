import { describe, expect, it } from "vitest";
import { decideUrlAction } from "@/lib/useAnalysisUnits";

/** 自分の画面を開いたままで、URL も変わっていない状態 */
const STAYING = { isOwnPage: true, hasReturned: false, isSpecified: true, isSameRequest: true, isDone: true };

describe("decideUrlAction：URL の指定を適用するか", () => {
  it("自分の画面でない間は、URL がどう変わっても何もしない", () => {
    for (const isSpecified of [true, false])
      for (const isSameRequest of [true, false])
        for (const isDone of [true, false])
          for (const hasReturned of [true, false])
            expect(decideUrlAction({ isOwnPage: false, hasReturned, isSpecified, isSameRequest, isDone })).toBe("none");
  });

  it("戻ったときに URL に指定があれば、前と同じ指定でも、もう一度適用する", () => {
    expect(decideUrlAction({ ...STAYING, hasReturned: true })).toBe("apply");
    expect(decideUrlAction({ ...STAYING, hasReturned: true, isSameRequest: false })).toBe("apply");
    expect(decideUrlAction({ ...STAYING, hasReturned: true, isDone: false })).toBe("apply");
  });

  it("戻ったときに URL に指定がなければ、選んでいた単位と対象を残す", () => {
    const returned = { ...STAYING, hasReturned: true, isSpecified: false };
    expect(decideUrlAction(returned)).toBe("none");
    // 指定ありの URL から離れて、指定なしの URL で戻ったとき
    expect(decideUrlAction({ ...returned, isSameRequest: false })).toBe("keepSelection");
  });

  it("適用が終わる前に離れて、指定なしの URL で戻ったときは、今の URL で始め直す", () => {
    const returned = { ...STAYING, hasReturned: true, isSpecified: false, isDone: false };
    expect(decideUrlAction({ ...returned, isSameRequest: false })).toBe("apply");
    // 同じ URL なら、止まっていた読み込みの続きを待つ
    expect(decideUrlAction(returned)).toBe("none");
  });

  it("自分の画面にいる間は、URL が変わったときだけ適用する", () => {
    expect(decideUrlAction(STAYING)).toBe("none");
    expect(decideUrlAction({ ...STAYING, isDone: false })).toBe("none");
    expect(decideUrlAction({ ...STAYING, isSameRequest: false })).toBe("apply");
    expect(decideUrlAction({ ...STAYING, isSameRequest: false, isSpecified: false })).toBe("apply");
  });
});
