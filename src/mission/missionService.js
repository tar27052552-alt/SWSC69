import { supabase } from '../supabaseClient.js';
import {
  BONUS_MISSIONS,
  SENIOR_MISSIONS,
  DEFAULT_GROUPS,
} from './missionsData.js';

const DEFAULT_SETTINGS = {
  id: 1,
  admin_pin: '9999',
  hide_scores: false,
  is_locked: false,
};

const BONUS_POINTS_BY_ID = new Map(
  BONUS_MISSIONS.map((mission) => [mission.id, mission.points])
);

const SENIOR_POINTS_BY_ID = new Map(
  SENIOR_MISSIONS.map((mission) => [mission.id, mission.points])
);

export async function fetchMissionState() {
  const [groupsRes, completionsRes, specialRes, settingsRes] = await Promise.all([
    supabase
      .from('mission_groups')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    supabase.from('mission_completions').select('*'),
    supabase
      .from('mission_special_scores')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('mission_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  if (groupsRes.error) throw groupsRes.error;
  if (completionsRes.error) throw completionsRes.error;
  if (specialRes.error) throw specialRes.error;
  if (settingsRes.error) throw settingsRes.error;

  const groups =
    groupsRes.data && groupsRes.data.length > 0
      ? groupsRes.data
      : DEFAULT_GROUPS;
  const completions = completionsRes.data || [];
  const specialScores = specialRes.data || [];
  const settings = settingsRes.data || { ...DEFAULT_SETTINGS };

  return { groups, completions, specialScores, settings };
}

export function subscribeMissionChanges(onChange) {
  const channelName = `mission-scoring-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const handler = (payload) => {
    if (typeof onChange === 'function') {
      onChange(payload);
    }
  };

  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'mission_groups' },
      handler
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'mission_completions' },
      handler
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'mission_special_scores' },
      handler
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'mission_settings' },
      handler
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function toggleMissionCompletion(groupId, missionId, completed, note) {
  const payload = {
    group_id: Number(groupId),
    mission_id: String(missionId),
    completed: Boolean(completed),
    updated_at: new Date().toISOString(),
  };

  if (note !== undefined) {
    payload.note = String(note ?? '');
  }

  const { data, error } = await supabase
    .from('mission_completions')
    .upsert(payload, { onConflict: 'group_id,mission_id' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateMissionNote(groupId, missionId, note) {
  const payload = {
    group_id: Number(groupId),
    mission_id: String(missionId),
    note: String(note ?? ''),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('mission_completions')
    .upsert(payload, { onConflict: 'group_id,mission_id' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function addSpecialScore(groupId, { title, points, note = '' }) {
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) {
    throw new Error('กรุณาระบุชื่อภารกิจพิเศษ');
  }

  const numericPoints = Number.parseInt(points, 10);
  if (Number.isNaN(numericPoints)) {
    throw new Error('กรุณาระบุคะแนนเป็นตัวเลข');
  }

  const { data, error } = await supabase
    .from('mission_special_scores')
    .insert({
      group_id: Number(groupId),
      title: cleanTitle,
      points: numericPoints,
      note: String(note ?? '').trim(),
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateSpecialScore(id, { title, points, note }) {
  const patch = {};

  if (title !== undefined) {
    const cleanTitle = String(title ?? '').trim();
    if (!cleanTitle) {
      throw new Error('กรุณาระบุชื่อภารกิจพิเศษ');
    }
    patch.title = cleanTitle;
  }

  if (points !== undefined) {
    const numericPoints = Number.parseInt(points, 10);
    if (Number.isNaN(numericPoints)) {
      throw new Error('กรุณาระบุคะแนนเป็นตัวเลข');
    }
    patch.points = numericPoints;
  }

  if (note !== undefined) {
    patch.note = String(note ?? '').trim();
  }

  const { data, error } = await supabase
    .from('mission_special_scores')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSpecialScore(id) {
  const { error } = await supabase
    .from('mission_special_scores')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
}

export async function updateGroup(groupId, { name, color, pin }) {
  const patch = {};

  if (name !== undefined) {
    const cleanName = String(name ?? '').trim();
    if (!cleanName) {
      throw new Error('กรุณาระบุชื่อกลุ่ม');
    }
    patch.name = cleanName;
  }

  if (color !== undefined) {
    patch.color = String(color);
  }

  if (pin !== undefined) {
    const cleanPin = String(pin ?? '').trim();
    if (!cleanPin) {
      throw new Error('กรุณาระบุรหัส PIN');
    }
    patch.pin = cleanPin;
  }

  const { data, error } = await supabase
    .from('mission_groups')
    .update(patch)
    .eq('id', Number(groupId))
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateSettings({ admin_pin, hide_scores, is_locked }) {
  const patch = {
    id: 1,
    updated_at: new Date().toISOString(),
  };

  if (admin_pin !== undefined) {
    const cleanPin = String(admin_pin ?? '').trim();
    if (!cleanPin) {
      throw new Error('กรุณาระบุรหัส Admin PIN');
    }
    patch.admin_pin = cleanPin;
  }

  if (hide_scores !== undefined) {
    patch.hide_scores = Boolean(hide_scores);
  }

  if (is_locked !== undefined) {
    patch.is_locked = Boolean(is_locked);
  }

  const { data, error } = await supabase
    .from('mission_settings')
    .upsert(patch, { onConflict: 'id' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function resetAllScores() {
  const [completionsRes, specialRes] = await Promise.all([
    supabase.from('mission_completions').delete().not('id', 'is', null),
    supabase.from('mission_special_scores').delete().not('id', 'is', null),
  ]);

  if (completionsRes.error) throw completionsRes.error;
  if (specialRes.error) throw specialRes.error;
  return true;
}

export function computeGroupScores(
  groups = [],
  completions = [],
  specialScores = []
) {
  const safeGroups = Array.isArray(groups) ? groups : [];
  const safeCompletions = Array.isArray(completions) ? completions : [];
  const safeSpecialScores = Array.isArray(specialScores) ? specialScores : [];

  const rows = safeGroups.map((group) => {
    const groupId = Number(group.id);
    let bonusPoints = 0;
    let bonusCount = 0;
    let seniorPoints = 0;
    let seniorCount = 0;
    let specialPoints = 0;
    let specialCount = 0;

    for (const item of safeCompletions) {
      if (Number(item.group_id) !== groupId || !item.completed) continue;

      if (BONUS_POINTS_BY_ID.has(item.mission_id)) {
        bonusPoints += BONUS_POINTS_BY_ID.get(item.mission_id);
        bonusCount += 1;
      } else if (SENIOR_POINTS_BY_ID.has(item.mission_id)) {
        seniorPoints += SENIOR_POINTS_BY_ID.get(item.mission_id);
        seniorCount += 1;
      }
    }

    for (const item of safeSpecialScores) {
      if (Number(item.group_id) !== groupId) continue;
      specialPoints += Number(item.points) || 0;
      specialCount += 1;
    }

    return {
      group,
      bonusPoints,
      bonusCount,
      seniorPoints,
      seniorCount,
      specialPoints,
      specialCount,
      totalPoints: bonusPoints + seniorPoints + specialPoints,
    };
  });

  return rows.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) {
      return b.totalPoints - a.totalPoints;
    }
    const orderA = a.group.sort_order ?? a.group.id ?? 0;
    const orderB = b.group.sort_order ?? b.group.id ?? 0;
    return orderA - orderB;
  });
}
