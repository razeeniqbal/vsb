import type { Kit } from './human';

const kit = (body: string, shorts: string): Kit => ({ body, shorts });

// Every colour on the 3D court: VSB blue and orange on a dark floor. Orange
// marks the player to watch, their footprints and each touch of the ball.
export const LOOK = {
  team: kit('#2F8DF2', '#174C8C'), star: kit('#FF6B2C', '#9C3A12'), rivals: kit('#8A94A3', '#4A525E'),
  sky: '#FFFFFF', ground: '#232C3A', sun: '#FFFFFF', rim: '#CFE4FF', // light
  back: '#0A0D12', floor: '#05070B', grid: '#151D29', free: '#0A0E15', court: '#152030', line: '#F4F1EA', // floor, outside in
  tape: '#F4F1EA', mesh: '#F4F1EA', post: '#687280',
  zone: '#168BFF', zoneOn: '#FF6B2C', zoneText: '#F4F1EA',
  arrow: '#F4F1EA', ring: '#FF6B2C', pick: '#F4F1EA', link: '#F4F1EA', good: '#4ADE80', bad: '#FF4D4D',
  tag: ['#1D2836', '#F4F1EA'], starTag: ['#FF6B2C', '#0A0D12'], // paper, ink
  ball: ['#FFD21F', '#1F6FE0', '#FFFFFF'], seam: '#2A3040', // a match ball: yellow, blue and white
  wall: '#141C28', pad: '#0F3A66', roof: '#0D131C', beam: '#223042', lamp: '#F3F6FA', // hall, seen from the player's eyes
  trace: '#FF6B2C', trail: '#F4F1EA', // footprints and touch rings, the ball's path
};
