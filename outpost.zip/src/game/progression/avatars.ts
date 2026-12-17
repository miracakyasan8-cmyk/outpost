import type { AvatarId } from '../types';

export interface AvatarMeta {
  id: AvatarId;
  name: string;
  title: string;
  src: string;
}

const svgUrl = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

export const AVATARS: AvatarMeta[] = [
  {
    id: 'raven',
    name: 'Kuzgun',
    title: 'Gece Gözcüsü',
    src: './art/raven.webp',
  },
  {
    id: 'viper',
    name: 'Engerek',
    title: 'Öncü Taarruz',
    src: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d242c"/><stop offset="1" stop-color="#0b1016"/></linearGradient>
      <linearGradient id="em" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6b3d"/><stop offset="1" stop-color="#b8251e"/></linearGradient></defs>
      <rect width="128" height="128" fill="url(#bg)"/>
      <path d="M12 18h104M12 110h104" stroke="#ff6b3d" stroke-opacity=".25" stroke-width="2"/>
      <path d="M64 20 100 44 86 92 64 108 42 92 28 44Z" fill="#10161e" stroke="#ff6b3d" stroke-width="3"/>
      <path d="M40 48 64 34 88 48 76 86 64 96 52 86Z" fill="url(#em)"/>
      <path d="M49 54 60 61 48 66Z M79 54 68 61 80 66Z" fill="#0e1319"/>
      <path d="M56 78 64 90 72 78" fill="none" stroke="#ffd2b0" stroke-width="3"/>
    </svg>`),
  },
  {
    id: 'aegis',
    name: 'Kalkan',
    title: 'Savunma Hattı',
    src: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17283b"/><stop offset="1" stop-color="#09111a"/></linearGradient>
      <linearGradient id="st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#87d2ff"/><stop offset="1" stop-color="#2a6ca3"/></linearGradient></defs>
      <rect width="128" height="128" fill="url(#bg)"/>
      <path d="M64 18 102 32v34c0 24-18 39-38 46-20-7-38-22-38-46V32Z" fill="#111d2a" stroke="url(#st)" stroke-width="4"/>
      <path d="M64 28 91 38v27c0 17-12 29-27 35V28Z" fill="url(#st)" fill-opacity=".24"/>
      <path d="M44 58h40M64 38v48" stroke="#9ee0ff" stroke-width="5"/>
      <circle cx="64" cy="58" r="8" fill="#101b26" stroke="#9ee0ff" stroke-width="3"/>
    </svg>`),
  },
  {
    id: 'falcon',
    name: 'Çöl Şahini',
    title: 'Hızlı İntikal',
    src: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#352617"/><stop offset="1" stop-color="#120e0a"/></linearGradient>
      <linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd978"/><stop offset="1" stop-color="#d6781f"/></linearGradient></defs>
      <rect width="128" height="128" fill="url(#bg)"/>
      <path d="M18 44 56 36 48 52 24 58Z M110 44 72 36 80 52 104 58Z" fill="url(#gd)"/>
      <path d="M26 64 56 56 50 70 30 74Z M102 64 72 56 78 70 98 74Z" fill="url(#gd)" fill-opacity=".8"/>
      <path d="M64 24 78 52 64 104 50 52Z" fill="#f7e3b0"/>
      <path d="M56 52h16l-8 16Z" fill="#1c140c"/>
    </svg>`),
  },
  {
    id: 'ghost',
    name: 'Nişancı',
    title: 'Uzun Mesafe',
    src: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <rect width="128" height="128" fill="#0d151c"/>
      <circle cx="64" cy="64" r="42" fill="none" stroke="#39d2eb" stroke-width="3" stroke-opacity=".85"/>
      <circle cx="64" cy="64" r="26" fill="none" stroke="#39d2eb" stroke-width="1.5" stroke-dasharray="6 5"/>
      <path d="M64 14v24M64 90v24M14 64h24M90 64h24" stroke="#85efff" stroke-width="3.5"/>
      <path d="M48 54 64 42 80 54 74 82H54Z" fill="#182734" stroke="#75ecff" stroke-width="2.5"/>
      <circle cx="64" cy="64" r="4.5" fill="#ff4f3d"/>
    </svg>`),
  },
  {
    id: 'anvil',
    name: 'Örs Timi',
    title: 'Ağır Zırh',
    src: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <rect width="128" height="128" fill="#181c20"/>
      <path d="M22 22h84v84H22Z" fill="none" stroke="#647485" stroke-width="2"/>
      <path d="M28 42h72l-12 20H40Z" fill="#adb8c2"/>
      <path d="M46 62h36l12 30H34Z" fill="#596673"/>
      <path d="M36 92h56v10H36Z" fill="#ff8f32"/>
      <path d="M52 49h24" stroke="#181c20" stroke-width="4"/>
    </svg>`),
  },
  {
    id: 'spectre',
    name: 'Gölge Kurt',
    title: 'Sessiz Baskın',
    src: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1f1730"/><stop offset="1" stop-color="#0b0b12"/></linearGradient></defs>
      <rect width="128" height="128" fill="url(#bg)"/>
      <path d="M32 28 50 48 64 40 78 48 96 28 92 72 64 104 36 72Z" fill="#2d2444" stroke="#b085ff" stroke-width="3"/>
      <path d="M46 58 58 63 48 69Z M82 58 70 63 80 69Z" fill="#d9c2ff"/>
      <path d="M54 80 64 90 74 80" fill="none" stroke="#ff7a45" stroke-width="3"/>
    </svg>`),
  },
  {
    id: 'crown',
    name: 'Öncü Lider',
    title: 'Elit Komuta',
    src: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b2012"/><stop offset="1" stop-color="#0c0b0d"/></linearGradient>
      <linearGradient id="au" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe78f"/><stop offset="1" stop-color="#c9851e"/></linearGradient></defs>
      <rect width="128" height="128" fill="url(#bg)"/>
      <polygon points="64,16 106,40 106,88 64,112 22,88 22,40" fill="none" stroke="url(#au)" stroke-width="3"/>
      <path d="M34 80 42 42 64 60 86 42 94 80Z" fill="url(#au)"/>
      <rect x="34" y="84" width="60" height="8" fill="#ff6f28"/>
      <circle cx="64" cy="36" r="5" fill="#fff3c4"/>
    </svg>`),
  },
];

export function getAvatar(id: AvatarId): AvatarMeta {
  return AVATARS.find(a => a.id === id) ?? AVATARS[0];
}
