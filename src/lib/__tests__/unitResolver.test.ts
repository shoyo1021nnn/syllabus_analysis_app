import { describe, expect, it } from 'vitest';
import {
  buildUnitIndex,
  parseUnitRequest,
  resolveRequest,
  resolveUnit,
  stripDepartmentPrefix,
  unitLinkQuery,
  type UnitQuery,
} from '@/lib/unitResolver';

// 大学と学科はすべて架空のもの。名前の形（接頭辞、学部全体が1学科、大学どうしの重なり）だけを実際に合わせている
const dept = (id: string, university_name: string, faculty_name: string, department_name: string) => ({
  id, university_name, faculty_name, department_name,
});
const faculty = (id: string, university_name: string, faculty_name: string) => ({ id, university_name, faculty_name });

const index = [
  ...buildUnitIndex(
    [
      dept('d-a-civil', '甲大学', '工学部', '土木学科'),
      dept('d-a-arch', '甲大学', '工学部', '建築学科'),
      dept('d-a-econ', '甲大学', '経済学部', '経済学部'), // 学部全体が1学科
      dept('d-a-agri1', '甲大学', '農学部', '生物学科'),
      dept('d-b-arch', '乙大学', '工学部', 'EA 建築学科'),
      dept('d-b-info', '乙大学', '工学部', 'EP 情報学科'),
      dept('d-b-agri', '乙大学', '農学部', '農学部'), // 甲大学の農学部は学部、乙大学の農学部は学科
      dept('d-c-sys', '丙大学', '情報学部', '情報学部_知能学科'),
      dept('d-gpt', '甲大学 gpt-x', '工学部', '実験学科'),
      dept('d-ex', '名古屋大学', '全学教育科目', '全学教育科目'), // excludedUnits.ts で除いている単位
    ],
    'department'
  ),
  ...buildUnitIndex(
    [
      faculty('f-a-eng', '甲大学', '工学部'),
      faculty('f-a-econ', '甲大学', '経済学部'),
      faculty('f-a-agri', '甲大学', '農学部'),
      faculty('f-b-eng', '乙大学', '工学部'),
      faculty('f-b-agri', '乙大学', '農学部'),
      faculty('f-c-info', '丙大学', '情報学部'),
      faculty('f-ex', '名古屋大学', '全学教育科目'),
    ],
    'faculty'
  ),
  ...buildUnitIndex(
    ['甲大学', '乙大学', '丙大学', '名古屋大学'].map((u) => ({ id: `u-${u}`, university_name: u })),
    'university'
  ),
];

const idOf = (query: UnitQuery, level?: Parameters<typeof resolveUnit>[2]) => resolveUnit(index, query, level)?.id ?? null;

describe('対象の照合：名前', () => {
  it('学科名の完全一致で、学科の単位を選ぶ', () => {
    expect(resolveUnit(index, { univ: '甲大学', dept: '建築学科' })).toMatchObject({ level: 'department', id: 'd-a-arch' });
    expect(idOf({ univ: '乙大学', dept: 'EP 情報学科' })).toBe('d-b-info');
    expect(idOf({ univ: '丙大学', dept: '情報学部_知能学科' })).toBe('d-c-sys');
  });

  it('学部全体が1学科の単位は、学科の単位で開く', () => {
    expect(resolveUnit(index, { univ: '甲大学', dept: '経済学部' })).toMatchObject({ level: 'department', id: 'd-a-econ' });
  });

  it('接頭辞を除いた学科名でも選ぶ', () => {
    expect(stripDepartmentPrefix('情報学部_知能学科', '情報学部')).toBe('知能学科');
    expect(stripDepartmentPrefix('EP 情報学科', '工学部')).toBe('情報学科');
    expect(stripDepartmentPrefix('土木学科', '工学部')).toBe('土木学科');
    expect(idOf({ univ: '乙大学', dept: '情報学科' })).toBe('d-b-info');
    expect(idOf({ univ: '丙大学', dept: '知能学科' })).toBe('d-c-sys');
  });

  it('学部名は、先頭の学科ではなく学部の単位で開く', () => {
    expect(resolveUnit(index, { univ: '甲大学', dept: '工学部' })).toMatchObject({ level: 'faculty', id: 'f-a-eng' });
  });

  it('大学名だけのときは、大学の単位で開く（学科名の欄に入っているときも同じ）', () => {
    expect(resolveUnit(index, { univ: '甲大学' })).toMatchObject({ level: 'university', id: 'u-甲大学' });
    expect(idOf({ dept: '甲大学' })).toBe('u-甲大学');
    expect(idOf({ univ: '甲大学', dept: '甲大学' })).toBe('u-甲大学');
  });

  it('大学名があれば、その大学の中だけで探す', () => {
    expect(idOf({ univ: '乙大学', dept: '建築学科' })).toBe('d-b-arch');
    expect(idOf({ univ: '乙大学', dept: '土木学科' })).toBeNull(); // 甲大学にだけある
    expect(idOf({ univ: '甲大学', dept: '乙大学' })).toBeNull();
  });

  it('大学名が一覧にないときは、大学名なしとみなさず、見つからないとする', () => {
    expect(idOf({ univ: 'Kou University', dept: '土木学科' })).toBeNull();
    expect(idOf({ univ: '存在しない大学' })).toBeNull();
  });

  it('大学名がなくても、1つの大学にだけある名前なら選ぶ', () => {
    expect(idOf({ dept: '土木学科' })).toBe('d-a-civil');
    expect(idOf({ dept: '知能学科' })).toBe('d-c-sys');
    expect(idOf({ dept: '経済学部' })).toBe('d-a-econ');
  });

  it('大学名がなく、複数の大学にある名前は、見つからないとする', () => {
    expect(idOf({ dept: '工学部' })).toBeNull();
    // 完全一致するのは甲大学だけだが、乙大学の「EA 建築学科」を指しているかもしれない
    expect(idOf({ dept: '建築学科' })).toBeNull();
    // 学科の単位で一致するのは乙大学だけだが、甲大学には農学部（学部）がある
    expect(idOf({ dept: '農学部' })).toBeNull();
  });

  it('分析の対象にしない単位と実験用レコードは、見つからないとする', () => {
    expect(idOf({ univ: '名古屋大学', dept: '全学教育科目' })).toBeNull();
    expect(idOf({ id: 'd-ex' })).toBeNull();
    expect(idOf({ id: 'f-ex' }, 'faculty')).toBeNull();
    expect(idOf({ id: 'd-gpt' })).toBeNull();
  });
});

describe('対象の照合：level', () => {
  it('指定した単位の中だけで探す', () => {
    expect(idOf({ univ: '甲大学', dept: '経済学部' }, 'faculty')).toBe('f-a-econ');
    expect(idOf({ univ: '甲大学', dept: '経済学部' }, 'department')).toBe('d-a-econ');
    expect(idOf({ univ: '甲大学' }, 'university')).toBe('u-甲大学');
  });

  it('level と名前が食い違うときは、見つからないとする', () => {
    expect(idOf({ univ: '甲大学', dept: '土木学科' }, 'faculty')).toBeNull();
    expect(idOf({ univ: '甲大学', dept: '工学部' }, 'department')).toBeNull();
    expect(idOf({ univ: '甲大学', dept: '工学部' }, 'university')).toBeNull();
    expect(idOf({ univ: '甲大学' }, 'department')).toBeNull();
  });
});

describe('対象の照合：ID', () => {
  it('ID だけで、どの単位の対象も選ぶ', () => {
    expect(resolveUnit(index, { id: 'd-b-info' })).toMatchObject({ level: 'department' });
    expect(resolveUnit(index, { id: 'f-b-eng' })).toMatchObject({ level: 'faculty' });
    expect(resolveUnit(index, { id: 'u-乙大学' })).toMatchObject({ level: 'university' });
  });

  it('ID が見つからないときは、名前で探す', () => {
    expect(idOf({ id: 'unknown', univ: '乙大学', dept: '情報学科' })).toBe('d-b-info');
    expect(idOf({ id: 'unknown' })).toBeNull();
  });

  it('対象自身の名前（学部名、接頭辞を除いた名前を含む）なら、ID を採用する', () => {
    for (const name of ['EP 情報学科', '情報学科', '工学部']) {
      expect(idOf({ id: 'd-b-info', univ: '乙大学', dept: name }), name).toBe('d-b-info');
    }
  });

  it('一覧にない名前（英訳など）は無視して、ID を採用する', () => {
    expect(idOf({ id: 'd-b-info', univ: 'Otsu University', dept: 'Information Engineering' })).toBe('d-b-info');
  });

  it('同じ名前が2つの単位にあるときは、食い違いとしない', () => {
    expect(idOf({ id: 'f-a-econ', univ: '甲大学', dept: '経済学部' })).toBe('f-a-econ');
    expect(idOf({ id: 'd-a-econ', univ: '甲大学', dept: '経済学部' })).toBe('d-a-econ');
  });

  it('別の対象の名前が渡されたときは、見つからないとする', () => {
    expect(idOf({ id: 'd-b-info', dept: '土木学科' })).toBeNull();
    expect(idOf({ id: 'd-b-info', univ: '甲大学' })).toBeNull();
    expect(idOf({ id: 'd-b-info', univ: '乙大学', dept: '知能学科' })).toBeNull(); // 接頭辞を除いた名前でも実在する
  });
});

describe('基準と比較の組（resolveRequest）', () => {
  it('比較は、基準の単位の中だけで探す', () => {
    const both = resolveRequest(index, { primary: { univ: '甲大学', dept: '工学部' }, compare: { univ: '乙大学', dept: '農学部' } });
    expect(both).toEqual({ level: 'faculty', primaryId: 'f-a-eng', compareId: 'f-b-agri', missing: {} });
  });

  it('比較の単位が基準と食い違うときは、比較だけ見つからないとする', () => {
    const byName = resolveRequest(index, { primary: { univ: '甲大学', dept: '土木学科' }, compare: { univ: '乙大学', dept: '工学部' } });
    expect(byName).toEqual({ level: 'department', primaryId: 'd-a-civil', compareId: null, missing: { compare: '乙大学 工学部' } });
    const byId = resolveRequest(index, { primary: { id: 'd-a-civil' }, compare: { id: 'f-b-eng' } });
    expect(byId).toMatchObject({ level: 'department', compareId: null, missing: { compare: 'ID: f-b-eng' } });
  });

  it('基準が見つからないときは、level の単位（なければ学科）で初期の対象を表示する', () => {
    expect(resolveRequest(index, { primary: { univ: '甲大学', dept: '医学部' }, compare: {} })).toEqual({
      level: 'department', primaryId: null, compareId: null, missing: { primary: '甲大学 医学部' },
    });
    expect(resolveRequest(index, { level: 'faculty', primary: { dept: '医学部' }, compare: {} })).toMatchObject({ level: 'faculty' });
  });

  it('対象の指定がないときは、注意を出さず、単位も変えない', () => {
    expect(resolveRequest(index, { primary: {}, compare: {} })).toEqual({ level: null, primaryId: null, compareId: null, missing: {} });
    expect(resolveRequest(index, { level: 'faculty', primary: {}, compare: {} })).toMatchObject({ level: 'faculty', missing: {} });
  });
});

describe('URL クエリ', () => {
  const parse = (query: string, withCompare = false) => parseUnitRequest(new URLSearchParams(query), { withCompare });

  it('どの名前のクエリも読み、空の値は指定なしとして扱う', () => {
    expect(parse('dept=建築学科&univ=甲大学').primary).toEqual({ id: undefined, dept: '建築学科', univ: '甲大学' });
    expect(parse('id=x').primary.id).toBe('x');
    expect(parse('targetId=x').primary.id).toBe('x');
    expect(resolveRequest(index, parse('primaryUniv=甲大学&primaryDept='))).toMatchObject({ level: 'university', primaryId: 'u-甲大学' });
  });

  it('知らない level は無視し、比較は使う画面だけが読む', () => {
    expect(parse('level=course').level).toBeUndefined();
    expect(parse('compareId=y').compare).toEqual({});
    expect(parse('compareId=y', true).compare.id).toBe('y');
  });

  it('アプリのリンクは、同じ名前の学科と学部を区別して開ける', () => {
    const open = (...unit: Parameters<typeof unitLinkQuery>) => resolveRequest(index, parse(unitLinkQuery(...unit))).primaryId;
    expect(open('甲大学', '経済学部', '経済学部')).toBe('d-a-econ');
    expect(open('甲大学', '経済学部')).toBe('f-a-econ');
    expect(open('甲大学')).toBe('u-甲大学');
  });
});
