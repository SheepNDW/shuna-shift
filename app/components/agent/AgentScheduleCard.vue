<script setup lang="ts">
// 探員詳情頁的單列排班:三欄式 schedule-row(日期 / 早晚 badge / 當日全體連結)。
//
// 樣式策略:layout / 間距 / 字級走 Tailwind utility;早 / 晚 badge 沿用
// components.css 的 .shift-icon-day / .shift-icon-night class(currentColor)。
//
// badge 渲染策略採 per-shift 而非單一 boolean,以保留每筆班次的時段與代班語意:
// 晚班時段以 textColor 還原(綠 15:00–19:30 / 橘 16:00–21:30 / 預設 17:30–21:30),
// textColor 為 #ff0000 / #1155cc 時額外標出「代班 / 換班」與原班探員名字,
// 避免使用者看不出該日是代班或不同時段晚班。
import type { AgentScheduleItem } from '~~/shared/types';
import {
  getNightShiftIconColor,
  getNightShiftTime,
  isLeaveColor,
  SUBSTITUTE_COLOR_MAP,
} from '~~/app/utils/colors';
import { type AgentCellNote, parseAgentCell } from '~~/shared/utils/agent-name';

const SUBSTITUTE_COLOR = SUBSTITUTE_COLOR_MAP.SUBSTITUTE;
const EXCHANGE_COLOR = SUBSTITUTE_COLOR_MAP.EXCHANGE;

/**
 * 括號內容的顯示字串。
 *
 * badge 此時已由 textColor 判定為代班／換班，這裡只是把括號裡寫的字印出來，
 * 不需要「認得出是哪位探員」的把握 —— 手填變體（`小楓(泠泠代)`、已卒業而不在
 * `AGENTS` 的名字）原樣顯示，比整段從畫面消失有用。
 *
 * 時段註記是唯一的例外：`亞米(~18:00)` 印成「原: ~18:00」會謊稱有原班探員。
 */
function noteLabel(note: AgentCellNote | null): string {
  if (!note || note.kind === 'time') return '';
  return note.kind === 'original-agent' ? note.agent : note.text;
}

interface ShiftMeta {
  iconColor: string;
  time: string;
  /** 括號內容；時段註記（`亞米(~18:00)`）留空，其餘原樣顯示 */
  originalAgent: string;
  substituteType: 'substitute' | 'exchange' | null;
  /** 灰字＝原排班但當天臨時不出勤；badge 走中性灰並加上「今日不出勤」小標 */
  isLeave: boolean;
}

function parseShift(
  shift: { name: string; textColor: string },
  type: 'day' | 'night'
): ShiftMeta {
  const originalAgent = noteLabel(parseAgentCell(shift.name).note);

  const substituteType: ShiftMeta['substituteType'] =
    shift.textColor === SUBSTITUTE_COLOR
      ? 'substitute'
      : shift.textColor === EXCHANGE_COLOR
        ? 'exchange'
        : null;

  const isLeave = isLeaveColor(shift.textColor);

  if (type === 'day') {
    return {
      iconColor: '',
      time: '13:30 ~ 17:30',
      originalAgent,
      substituteType,
      isLeave,
    };
  }

  // 灰字暫離時 textColor 已非綠/橘，故時段退回預設且不套色（無從還原原時段）
  return {
    iconColor: isLeave ? '' : getNightShiftIconColor(shift.textColor),
    time: getNightShiftTime(shift.textColor),
    originalAgent,
    substituteType,
    isLeave,
  };
}

const { schedule, isLast = false } = defineProps<{
  schedule: AgentScheduleItem;
  /**
   * 這一列是「上一次出勤」（過去的日子）而不是近期排班。
   * 會多一個標記、底色退一階，並拿掉「當日全體」連結 —— /shifts 只列今天之後的
   * 日子，過去的日期連過去找不到那一天。
   */
  isLast?: boolean;
}>();

const today = computed(() => isToday(schedule.date.iso));
const parsed = computed(() => parseDateLabel(schedule.date.datetime));
const weekday = computed(() => getWeekdayLabel(schedule.date.iso));

// 日期標籤不帶年份。近期排班從上下文就知道是哪一年；上一次出勤可能是很久以前
// （卒業的探員尤其如此），不在今年時補上年份，免得去年的「12月20日」讀起來像上個月。
const dateLabel = computed(() => {
  const year = schedule.date.iso.slice(0, 4);
  if (!isLast || year === String(getCurrentYear())) return schedule.date.datetime;

  return `${year}年${schedule.date.datetime}`;
});

const dayShiftMetas = computed(() =>
  schedule.dayShifts.map((shift) => parseShift(shift, 'day'))
);
const nightShiftMetas = computed(() =>
  schedule.nightShifts.map((shift) => parseShift(shift, 'night'))
);
</script>

<template>
  <li
    class="grid items-center gap-4 border-b border-rule-2 px-5 py-4 last:border-b-0 max-[920px]:grid-cols-1 max-[920px]:gap-2 sm:grid-cols-[220px_1fr_auto] sm:gap-5"
    :class="{ 'bg-shu-soft': today, 'bg-paper-2': isLast }"
    data-testid="agent-schedule-row"
    :data-today="today"
    :data-last="isLast"
  >
    <!-- flex-wrap：補了年份的日期加上標記會超過這一欄的寬度，讓標記自己換行 -->
    <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span
        class="mono tnum text-fs-18"
        :class="isLast ? 'text-ink-soft' : 'text-ink'"
        data-testid="agent-schedule-date"
      >{{ dateLabel }}</span>
      <span
        v-if="parsed"
        class="serif text-fs-15 text-ink-soft"
        data-testid="agent-schedule-weekday"
      >星期{{ weekday }}</span>
      <span
        v-if="today"
        class="stamp-label text-shu"
        data-testid="agent-schedule-today"
      >TODAY</span>
      <span
        v-if="isLast"
        class="stamp-label"
        data-testid="agent-schedule-last"
      >上次出勤</span>
    </div>

    <div class="flex flex-col gap-1.5" data-testid="agent-schedule-badges">
      <div
        v-for="(meta, i) in dayShiftMetas"
        :key="`d-${i}`"
        class="flex flex-wrap items-center gap-2"
      >
        <span
          :class="[
            meta.isLeave ? 'shift-icon-leave' : 'shift-icon-day',
            'inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-fs-13',
          ]"
          data-testid="agent-schedule-badge-day"
          :data-leave="meta.isLeave"
        >
          <span class="block h-3.5 w-3.5">
            <ShiftGlyph type="day" />
          </span>
          早班 {{ meta.time }}
        </span>
        <span
          v-if="meta.isLeave"
          class="inline-flex items-center gap-1 text-fs-12 text-ink-mute"
          data-testid="agent-schedule-leave-day"
        >
          <span aria-hidden="true">✕</span>
          今日不出勤
        </span>
        <span
          v-else-if="meta.substituteType"
          class="inline-flex items-center gap-1 text-fs-12"
          :style="{ color: meta.substituteType === 'substitute' ? SUBSTITUTE_COLOR : EXCHANGE_COLOR }"
          :data-substitute-type="meta.substituteType"
          data-testid="agent-schedule-substitute"
        >
          <span aria-hidden="true">{{ meta.substituteType === 'substitute' ? '↻' : '⇄' }}</span>
          {{ meta.substituteType === 'substitute' ? '代班' : '換班' }}
          <span v-if="meta.originalAgent" class="text-ink-mute">(原: {{ meta.originalAgent }})</span>
        </span>
      </div>
      <div
        v-for="(meta, i) in nightShiftMetas"
        :key="`n-${i}`"
        class="flex flex-wrap items-center gap-2"
      >
        <span
          :class="[
            meta.isLeave ? 'shift-icon-leave' : 'shift-icon-night',
            'inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-fs-13',
          ]"
          :style="!meta.isLeave && meta.iconColor ? { color: meta.iconColor } : undefined"
          data-testid="agent-schedule-badge-night"
          :data-leave="meta.isLeave"
        >
          <span class="block h-3.5 w-3.5">
            <ShiftGlyph type="night" />
          </span>
          晚班 {{ meta.time }}
        </span>
        <span
          v-if="meta.isLeave"
          class="inline-flex items-center gap-1 text-fs-12 text-ink-mute"
          data-testid="agent-schedule-leave-night"
        >
          <span aria-hidden="true">✕</span>
          今日不出勤
        </span>
        <span
          v-else-if="meta.substituteType"
          class="inline-flex items-center gap-1 text-fs-12"
          :style="{ color: meta.substituteType === 'substitute' ? SUBSTITUTE_COLOR : EXCHANGE_COLOR }"
          :data-substitute-type="meta.substituteType"
          data-testid="agent-schedule-substitute"
        >
          <span aria-hidden="true">{{ meta.substituteType === 'substitute' ? '↻' : '⇄' }}</span>
          {{ meta.substituteType === 'substitute' ? '代班' : '換班' }}
          <span v-if="meta.originalAgent" class="text-ink-mute">(原: {{ meta.originalAgent }})</span>
        </span>
      </div>
    </div>

    <NuxtLink
      v-if="!isLast"
      :to="`/shifts?date=${schedule.date.iso}`"
      class="text-fs-13 text-ink-soft transition-colors hover:text-shu"
      data-testid="agent-schedule-link"
    >當日全體 →</NuxtLink>
  </li>
</template>
