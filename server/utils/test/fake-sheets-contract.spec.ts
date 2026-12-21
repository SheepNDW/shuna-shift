import { describe, expect, it } from 'vitest';
import {
  CURRENT_SHEET_TITLE,
  FILTER_AGENT,
  FUTURE_OFFSETS,
  HISTORY_ONLY_AGENT,
  HISTORY_SHEET_TITLE,
  REGULAR_AGENT,
  SCROLL_TARGET_OFFSET,
  TODAY_AGENTS,
  addDays,
  buildSpreadsheetResponse,
  hasFilterAgent,
  taipeiTodayIso,
} from '~~/test/e2e/fake-sheets/data';
import { AGENTS } from '~~/shared/constant';
import { parseSheetTitles, parseSheetsResponse, resolveSheetTitle } from '../sheets';
import { calculateAgentStatistics, filterRecentMonths, findLastShifts } from '../statistics';
import { transformSheetDataToSchedules } from '../transformer';

/**
 * e2e 用的假 Sheets 資料，必須長得跟真的 `spreadsheets.get` 回應一樣，否則 e2e 測到的
 * 就不是正式的解析流程。這支把假資料直接餵進正式的 parser / transformer：假資料的形狀
 * 走樣時，在這裡就會紅，不必等到 build 完、開瀏覽器才發現整頁是空的。
 */
const TODAY = '2026-03-15';

function schedulesOf(title: string) {
  const raw = buildSpreadsheetResponse([`${title}!A5:C`], TODAY);
  return transformSheetDataToSchedules(parseSheetsResponse(raw).get(title) ?? []);
}

describe('假 Sheets 資料：只要 metadata 的請求', () => {
  it('回傳的標題清單要能解析出唯一一張使用中的歷史班表', () => {
    const titles = parseSheetTitles(buildSpreadsheetResponse([], TODAY));

    expect(titles).toContain(CURRENT_SHEET_TITLE);
    expect(resolveSheetTitle(titles, '過去班表')).toBe(HISTORY_SHEET_TITLE);
  });
});

describe('假 Sheets 資料：當期班表', () => {
  const schedules = schedulesOf(CURRENT_SHEET_TITLE);
  const futureIsos = FUTURE_OFFSETS.map((offset) => addDays(TODAY, offset));

  it('今天那一筆的早晚班探員要與 TODAY_AGENTS 一致', () => {
    const today = schedules.find((schedule) => schedule.date.iso === TODAY);

    expect(today?.day.map((agent) => agent.name)).toEqual(TODAY_AGENTS.day);
    expect(today?.night.map((agent) => agent.name)).toEqual(TODAY_AGENTS.night);
  });

  it('今天起的每一天都要有班，而且最後那列「尚未排班」的白底日期要被濾掉', () => {
    const fromToday = schedules.filter((schedule) => schedule.date.iso >= TODAY);

    expect(fromToday.map((schedule) => schedule.date.iso)).toEqual(futureIsos);
  });

  it('篩選用的探員要在 AGENTS 裡，而且還沒畢業（畢業的探員不會出現在篩選列）', () => {
    // 少了這條，那位探員畢業時只有 e2e 會紅，而且症狀是「點不到按鈕而逾時」，看不出原因
    const agent = AGENTS.get(FILTER_AGENT);

    expect(agent).toBeDefined();
    expect(agent?.isGraduated ?? false).toBe(false);
  });

  it('篩選用的探員只在部分日子有班（全有或全無的話，篩選測試就測不出東西）', () => {
    const daysWithFilterAgent = schedules
      .filter((schedule) => schedule.date.iso >= TODAY)
      .filter((schedule) =>
        [...schedule.day, ...schedule.night].some((agent) => agent.name === FILTER_AGENT),
      )
      .map((schedule) => schedule.date.iso);

    expect(daysWithFilterAgent).toEqual(
      FUTURE_OFFSETS.filter(hasFilterAgent).map((offset) => addDays(TODAY, offset)),
    );
    expect(daysWithFilterAgent.length).toBeGreaterThan(0);
    expect(daysWithFilterAgent.length).toBeLessThan(futureIsos.length);
  });

  it('捲動測試的目標日後面要還有好幾天（排在最後的話，頁面捲不到讓它貼齊上緣）', () => {
    const daysAfterTarget = FUTURE_OFFSETS.filter((offset) => offset > SCROLL_TARGET_OFFSET);

    expect(FUTURE_OFFSETS).toContain(SCROLL_TARGET_OFFSET);
    expect(daysAfterTarget.length).toBeGreaterThanOrEqual(5);
  });
});

describe('假 Sheets 資料：歷史班表', () => {
  it('近三個月內要有已發生的班，統計才算得出東西', () => {
    const all = [...schedulesOf(HISTORY_SHEET_TITLE), ...schedulesOf(CURRENT_SHEET_TITLE)];

    const statistics = calculateAgentStatistics(filterRecentMonths(all, 3, TODAY));

    expect(statistics.length).toBeGreaterThan(0);
    expect(statistics.every((entry) => entry.total > 0)).toBe(true);
  });

  it('歷史與當期的日期不重疊，合併後也沒有缺日', () => {
    const isos = [...schedulesOf(HISTORY_SHEET_TITLE), ...schedulesOf(CURRENT_SHEET_TITLE)].map(
      (schedule) => schedule.date.iso,
    );

    const expected = Array.from({ length: isos.length }, (_, index) => addDays(isos[0]!, index));
    expect(isos).toEqual(expected);
  });
});

/**
 * e2e 的個人頁測試直接寫死「這位探員的上一次出勤是幾天前」。那個數字是從 `rosterFor`
 * 的輪班規則推出來的，規則一改就會對不上 —— 這裡拿正式的 `findLastShifts` 對一次。
 */
describe('假 Sheets 資料：個人頁測試用的探員', () => {
  const current = schedulesOf(CURRENT_SHEET_TITLE);
  const history = schedulesOf(HISTORY_SHEET_TITLE);
  const lastShifts = findLastShifts([...history, ...current], TODAY);

  const worksOn = (schedules: typeof current, name: string): string[] =>
    schedules
      .filter((schedule) =>
        [...schedule.day, ...schedule.night].some((agent) => agent.name === name),
      )
      .map((schedule) => schedule.date.iso);

  it('兩位探員的 id 與名字要對得上 AGENTS', () => {
    expect(AGENTS.get(REGULAR_AGENT.name)?.id).toBe(REGULAR_AGENT.id);
    expect(AGENTS.get(HISTORY_ONLY_AGENT.name)?.id).toBe(HISTORY_ONLY_AGENT.id);
  });

  it('一般探員今天有班，上一次出勤是 lastShiftOffset 那一天', () => {
    expect(worksOn(current, REGULAR_AGENT.name)).toContain(TODAY);
    expect(lastShifts[REGULAR_AGENT.id]?.date.iso).toBe(
      addDays(TODAY, REGULAR_AGENT.lastShiftOffset),
    );
  });

  it('只在歷史班表出現的探員：當期班表沒有他，上一次出勤是 lastShiftOffset 那一天', () => {
    expect(worksOn(current, HISTORY_ONLY_AGENT.name)).toEqual([]);
    expect(worksOn(history, HISTORY_ONLY_AGENT.name)).toEqual([
      addDays(TODAY, HISTORY_ONLY_AGENT.lastShiftOffset),
    ]);
    expect(lastShifts[HISTORY_ONLY_AGENT.id]?.date.iso).toBe(
      addDays(TODAY, HISTORY_ONLY_AGENT.lastShiftOffset),
    );
  });

  // 卒業探員的個人頁不顯示上一次出勤。少了這條，那位探員卒業時只有 e2e 會紅，
  // 而且症狀是「找不到上次出勤那一列」，看不出原因
  it('只在歷史班表出現的探員要還沒畢業', () => {
    expect(AGENTS.get(HISTORY_ONLY_AGENT.name)?.isGraduated ?? false).toBe(false);
  });

  /**
   * e2e 靠這位探員擋「上一次出勤被限縮在近三個月」：統計 API 把統計窗內的班表
   * （而不是全部班表）交給 `findLastShifts` 時，只有落在窗外的那一天才會查不到。
   */
  it('只在歷史班表出現的探員，上一次出勤要落在近三個月的統計窗之外', () => {
    /** 三個月的統計窗最長是 92 天（例如 5/31 → 8/31） */
    const LONGEST_WINDOW_DAYS = 92;
    const recentIsos = filterRecentMonths([...history, ...current], 3, TODAY).map(
      (schedule) => schedule.date.iso,
    );

    // 不管今天是哪一天都要成立，所以連天數本身也驗
    expect(-HISTORY_ONLY_AGENT.lastShiftOffset).toBeGreaterThan(LONGEST_WINDOW_DAYS);
    expect(recentIsos).not.toContain(addDays(TODAY, HISTORY_ONLY_AGENT.lastShiftOffset));
  });
});

describe('假 Sheets 資料：其他', () => {
  it('請求了不存在的 sheet 時要拋錯，而不是回一張空表', () => {
    expect(() => buildSpreadsheetResponse(['沒有這張!A5:C'], TODAY)).toThrow(/沒有這張/);
  });

  it('taipeiTodayIso 以台北時區判定：UTC 16:00 之後台北已經是隔天', () => {
    expect(taipeiTodayIso(new Date('2026-03-14T15:59:00Z'))).toBe('2026-03-14');
    expect(taipeiTodayIso(new Date('2026-03-14T16:00:00Z'))).toBe('2026-03-15');
  });

  it('addDays 跨月、跨年都要正確', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});
