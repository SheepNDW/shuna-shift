import type { AgentScheduleItem } from '~~/shared/types';
import { keepWorkedShifts } from '~~/shared/utils/agent-schedule';

/** 探員頁「近期排班」區塊要畫的內容 */
export interface AgentScheduleView {
  /** 上一次出勤；查不到時為 null */
  lastShift: AgentScheduleItem | null;
  /** 今天與之後的排班，維持班表原本的順序 */
  upcoming: AgentScheduleItem[];
}

/**
 * 把一位探員的排班整理成「上一次出勤 + 今天之後」。
 *
 * 上一次出勤有兩個來源，取日期較新的那個：
 * - `historyLastShift`：統計 API 從歷史班表算出來的。
 * - `schedules` 裡今天以前的列：當期班表不會每天清，過去幾天常常還留著。
 *
 * 兩個都要看，是因為統計 API 最多陳舊 6 小時 —— 它在昨天算出來的「上一次」不含
 * 昨天，而昨天那列多半還在當期班表裡。反過來只看當期班表也不行：那幾列被搬到
 * 歷史班表之後，這裡就查不到了。
 *
 * 剩下的破口是「統計還停在昨天，而昨天那列已經被搬走」：這時顯示的是更早的一次，
 * 最多持續到統計快取過期。
 *
 * @param schedules - 當期班表裡這位探員的班（`useAgent` 的 `agentSchedules`）
 * @param historyLastShift - 統計 API 給的上一次出勤；沒有或還沒載到時傳 null
 * @param todayIso - 台北的今天
 */
export function buildAgentScheduleView(
  schedules: AgentScheduleItem[],
  historyLastShift: AgentScheduleItem | null,
  todayIso: string,
): AgentScheduleView {
  const upcoming = schedules.filter((item) => item.date.iso >= todayIso);

  const pastWorked = schedules
    .filter((item) => item.date.iso < todayIso)
    .map(keepWorkedShifts)
    .filter((item) => item !== null);

  // 歷史紀錄排在前面：同一天兩邊都有時，由後面的當期班表蓋過（它的快取比較短）。
  // 日期再檢查一次是防時鐘不同步 —— 今天的班同時掛在「上次出勤」與 upcoming 會很怪。
  const candidates = [
    ...(historyLastShift && historyLastShift.date.iso < todayIso ? [historyLastShift] : []),
    ...pastWorked,
  ];

  const lastShift = candidates.reduce<AgentScheduleItem | null>(
    (latest, item) => (latest && latest.date.iso > item.date.iso ? latest : item),
    null,
  );

  return { lastShift, upcoming };
}
