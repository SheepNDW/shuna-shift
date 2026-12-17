import { AGENTS } from '~~/shared/constant';
import type { AgentScheduleItem } from '~~/shared/types';
import { pickAgentShifts } from '~~/shared/utils/agent-schedule';

export async function useAgent(agentId: string) {
  // hasError 一併代理出去：探員頁只看 agentSchedules 長度的話，班表抓失敗會與
  // 「這位探員這段期間真的沒班」渲染成同一個空狀態。
  const { schedules, hasError } = await useSchedules();

  const agentInfo = computed(() => {
    const agent = Array.from(AGENTS.values()).find((a) => a.id === agentId);

    if (!agent) return null;

    return agent;
  });

  // 當期班表裡這位探員的班。班表有幾天就回幾天，不分過去或未來 ——
  // 當期班表常留著前幾天的列，要不要顯示由頁面決定（見 buildAgentScheduleView）。
  const agentSchedules = computed<AgentScheduleItem[]>(() => {
    if (!agentInfo.value) return [];

    return schedules.value
      .map((schedule) => pickAgentShifts(schedule, agentId))
      .filter((item) => item !== null);
  });

  return {
    agentInfo,
    agentSchedules,
    hasError,
  };
}
