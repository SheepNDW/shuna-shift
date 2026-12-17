// 「這一天裡，哪些班是這位探員的」—— 探員頁（client）與上一次出勤的計算（server）
// 共用同一份判定，免得同一格資料在兩邊被算成不同的人。

import { AGENTS } from '../constant';
import type { AgentScheduleItem, ShiftSchedule } from '../types';
import { parseAgentCell } from './agent-name';
import { isLeaveColor } from './colors';

/**
 * 班表儲存格是哪位探員的班。
 *
 * 括號、emoji、別名都交給 `parseAgentCell` 處理，所以代班格（`小楓(泠泠)`）算在
 * 當班的小楓身上。
 *
 * @param cellName - 班表原始字串
 * @returns 探員 id；不在 `AGENTS` 裡的名字回傳 null
 */
export function resolveAgentId(cellName: string): string | null {
  return AGENTS.get(parseAgentCell(cellName).name)?.id ?? null;
}

/**
 * 取出某位探員在這一天的班次。
 *
 * 灰字（當天不出勤）的班次原樣留著：探員頁要把它畫成「今日不出勤」。
 * 只想要實際出勤的班次時，再過一次 {@link keepWorkedShifts}。
 *
 * @returns 當天沒有這位探員的班時回傳 null
 */
export function pickAgentShifts(
  schedule: ShiftSchedule,
  agentId: string,
): AgentScheduleItem | null {
  const isThisAgent = (cell: { name: string }): boolean => resolveAgentId(cell.name) === agentId;

  const dayShifts = schedule.day.filter(isThisAgent);
  const nightShifts = schedule.night.filter(isThisAgent);
  if (dayShifts.length === 0 && nightShifts.length === 0) return null;

  return { date: schedule.date, dayShifts, nightShifts };
}

/**
 * 只留下實際出勤的班次，拿掉灰字（原本有排、當天沒來）。
 *
 * 與統計同一個定義（`calculateAgentStatistics` 也跳過灰字）：兩邊不一致的話，
 * 探員頁會把一個沒被算進出勤次數的日子標成「上次出勤」。
 *
 * @returns 一班都不剩時回傳 null
 */
export function keepWorkedShifts(item: AgentScheduleItem): AgentScheduleItem | null {
  const isWorked = (cell: { textColor: string }): boolean => !isLeaveColor(cell.textColor);

  const dayShifts = item.dayShifts.filter(isWorked);
  const nightShifts = item.nightShifts.filter(isWorked);
  if (dayShifts.length === 0 && nightShifts.length === 0) return null;

  return { ...item, dayShifts, nightShifts };
}
