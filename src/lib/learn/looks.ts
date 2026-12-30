import type { Kit } from './human';

// How the 3D court is coloured, both in VSB blue and orange. `studio`, the
// default, is a dark court with plain figures, a trail behind the ball, a ring
// at each touch and the watched player's footprints. `club` is a blue court
// with dressed players.
export type LookId = 'club' | 'studio';
export interface Look {
  team: Kit; star: Kit; rivals: Kit;
  sky: string; ground: string; sun: string; rim: string; // light
  back: string; floor: string; free: string; court: string; line: string; sheen: number; // floor, outside in
  tape: string; mesh: string; meshOpacity: number; post: string;
  zone: string; zoneOn: string; zoneText: string; zoneOpacity: [number, number]; // resting, lit
  arrow: string; ring: string; pick: string; link: string; good: string; bad: string;
  tag: string; tagText: string; tagRound: number; starTag?: [string, string];
  ball: [string, string, string]; seam: string;
  wall: string; pad: string; roof: string; beam: string; // hall, seen from the player's eyes
  trace?: string; trail?: string; grid?: string; // footprints and touch rings, the ball's path, the floor beyond the court
}

export const LOOKS: Record<LookId, Look> = {
  club: {
    team: { jersey: '#1470D6', trim: '#F4F1EA', shorts: '#0E1830' }, star: { jersey: '#FF5A1C', trim: '#F4F1EA', shorts: '#0E1830' }, rivals: { jersey: '#7C8696', trim: '#C9CED6', shorts: '#23282F' },
    sky: '#CFE4FF', ground: '#1A2634', sun: '#FFF6E8', rim: '#5CAEFF',
    back: '#0A0D12', floor: '#04060A', free: '#0A121D', court: '#0B4A80', line: '#E6E3DC', sheen: 1,
    tape: '#F4F1EA', mesh: '#F4F1EA', meshOpacity: 0.6, post: '#687280',
    zone: '#168BFF', zoneOn: '#FF6B2C', zoneText: '#FFFFFF', zoneOpacity: [0.22, 0.4],
    arrow: '#F4F1EA', ring: '#FF6B2C', pick: '#F4F1EA', link: '#F4F1EA', good: '#4ADE80', bad: '#FF4D4D',
    tag: 'rgba(10,13,18,0.88)', tagText: '#F4F1EA', tagRound: 14,
    ball: ['#F4F1EA', '#F2C230', '#2456A6'], seam: 'rgba(10,13,18,0.35)',
    wall: '#1B2736', pad: '#0F4C86', roof: '#121B27', beam: '#2A394C',
  },
  studio: {
    team: { jersey: '#2F8DF2', trim: '#2F8DF2', shorts: '#174C8C', plain: true }, star: { jersey: '#FF6B2C', trim: '#FF6B2C', shorts: '#9C3A12', plain: true }, rivals: { jersey: '#8A94A3', trim: '#8A94A3', shorts: '#4A525E', plain: true },
    sky: '#FFFFFF', ground: '#232C3A', sun: '#FFFFFF', rim: '#CFE4FF',
    back: '#0A0D12', floor: '#05070B', free: '#0A0E15', court: '#152030', line: '#F4F1EA', sheen: 0.12,
    tape: '#F4F1EA', mesh: '#F4F1EA', meshOpacity: 0.32, post: '#687280',
    zone: '#168BFF', zoneOn: '#FF6B2C', zoneText: '#F4F1EA', zoneOpacity: [0.2, 0.36],
    arrow: '#F4F1EA', ring: '#FF6B2C', pick: '#F4F1EA', link: '#F4F1EA', good: '#4ADE80', bad: '#FF4D4D',
    tag: '#1D2836', tagText: '#F4F1EA', tagRound: 42, starTag: ['#FF6B2C', '#0A0D12'],
    ball: ['#FFFFFF', '#F4F1EA', '#E6E3DC'], seam: 'rgba(10,13,18,0.55)',
    wall: '#141C28', pad: '#0F3A66', roof: '#0D131C', beam: '#223042',
    trace: '#FF6B2C', trail: '#F4F1EA', grid: '#151D29',
  },
};
