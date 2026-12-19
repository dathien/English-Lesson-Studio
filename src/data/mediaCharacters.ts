import type {MediaCharacterProfile} from '../types/education';

function makePortraitSvgDataUrl(opts: {
  bg: string;
  skin: string;
  hair: string;
  shirt: string;
  accent: string;
  initials: string;
  hairStyle: 'short' | 'bob' | 'long' | 'curly' | 'bun';
  glasses?: boolean;
}): string {
  const hairSvg =
    opts.hairStyle === 'long'
      ? `<path d="M52 55 C52 24, 148 24, 148 55 L154 138 C142 146, 130 132, 130 116 L70 116 C70 132, 58 146, 46 138 Z" fill="${opts.hair}"/>`
      : opts.hairStyle === 'bob'
        ? `<path d="M56 58 C56 26, 144 26, 144 58 L148 108 L52 108 Z" fill="${opts.hair}"/>`
        : opts.hairStyle === 'curly'
          ? `<circle cx="72" cy="48" r="18" fill="${opts.hair}"/><circle cx="100" cy="36" r="20" fill="${opts.hair}"/><circle cx="128" cy="48" r="18" fill="${opts.hair}"/><circle cx="62" cy="68" r="14" fill="${opts.hair}"/><circle cx="138" cy="68" r="14" fill="${opts.hair}"/>`
          : opts.hairStyle === 'bun'
            ? `<circle cx="100" cy="24" r="14" fill="${opts.hair}"/><path d="M60 62 C60 30, 140 30, 140 62 Z" fill="${opts.hair}"/>`
            : `<path d="M60 66 C60 30, 140 30, 140 66 L132 58 L68 58 Z" fill="${opts.hair}"/>`;

  const glassesSvg = opts.glasses
    ? `<rect x="75" y="74" width="20" height="14" rx="4" fill="none" stroke="#1E293B" stroke-width="2.5"/><rect x="105" y="74" width="20" height="14" rx="4" fill="none" stroke="#1E293B" stroke-width="2.5"/><line x1="95" y1="81" x2="105" y2="81" stroke="#1E293B" stroke-width="2.5"/>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
    <rect width="200" height="200" rx="28" fill="${opts.bg}"/>
    <circle cx="100" cy="184" r="56" fill="${opts.shirt}"/>
    <rect x="86" y="114" width="28" height="26" rx="10" fill="${opts.skin}"/>
    <path d="M84 134 Q100 150 116 134" fill="none" stroke="${opts.accent}" stroke-width="6" stroke-linecap="round"/>
    ${hairSvg}
    <ellipse cx="100" cy="82" rx="34" ry="38" fill="${opts.skin}"/>
    <circle cx="85" cy="81" r="4" fill="#0F172A"/>
    <circle cx="115" cy="81" r="4" fill="#0F172A"/>
    ${glassesSvg}
    <path d="M88 99 Q100 109 112 99" fill="none" stroke="#B45309" stroke-width="3" stroke-linecap="round"/>
    <rect x="140" y="16" width="44" height="24" rx="8" fill="#0F172A" fill-opacity="0.78"/>
    <text x="162" y="32" font-family="Arial,sans-serif" font-size="11" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${opts.initials}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * 9 completely original characters designed for English Lesson Studio.
 * Offline-ready SVG reference portraits — zero external URLs or copied brands.
 */
export const ORIGINAL_MEDIA_CHARACTERS: MediaCharacterProfile[] = [
  {
    id: 'char-01',
    characterCode: 'ELS-C01',
    name: 'An',
    ageGroup: 'Tiểu học (8–10 tuổi)',
    hair: 'Tóc bob đen ngắn có mái thưa',
    outfit: 'Áo thun xanh da trời, yếm jeans',
    traits: 'Năng động, thích đọc sách và đạp xe',
    style: '2d_illustration',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#E0F2FE', skin: '#FCD5B5', hair: '#1E293B', shirt: '#2563EB', accent: '#FFFFFF', initials: 'C01', hairStyle: 'bob'}),
  },
  {
    id: 'char-02',
    characterCode: 'ELS-C02',
    name: 'Khang',
    ageGroup: 'Tiểu học (9–11 tuổi)',
    hair: 'Tóc ngắn nâu đậm, đeo kính tròn',
    outfit: 'Áo polo xanh lá cây cổ trắng',
    traits: 'Ham học hỏi, thích khoa học và lắp ráp robot',
    style: '2d_illustration',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#DCFCE7', skin: '#F8CEAC', hair: '#3B2F2F', shirt: '#059669', accent: '#FEF08A', initials: 'C02', hairStyle: 'short', glasses: true}),
  },
  {
    id: 'char-03',
    characterCode: 'ELS-C03',
    name: 'Vy',
    ageGroup: 'THCS (11–14 tuổi)',
    hair: 'Tóc dài nâu hạt dẻ buộc nửa',
    outfit: 'Áo sơ mi cam nhạt, khăn quàng nhỏ',
    traits: 'Sáng tạo, yêu âm nhạc và vẽ tranh',
    style: '3d_cartoon',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#FFEDD5', skin: '#FDE0C6', hair: '#78350F', shirt: '#EA580C', accent: '#FDE68A', initials: 'C03', hairStyle: 'long'}),
  },
  {
    id: 'char-04',
    characterCode: 'ELS-C04',
    name: 'Đức',
    ageGroup: 'THCS (12–15 tuổi)',
    hair: 'Tóc xoăn nhẹ màu đen',
    outfit: 'Áo hoodie xám phối xanh cobalt',
    traits: 'Vui tính, chơi cầu lông giỏi',
    style: '3d_cartoon',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#E2E8F0', skin: '#F2C19E', hair: '#0F172A', shirt: '#1D4ED8', accent: '#93C5FD', initials: 'C04', hairStyle: 'curly'}),
  },
  {
    id: 'char-05',
    characterCode: 'ELS-C05',
    name: 'Hà Linh',
    ageGroup: 'THPT (15–17 tuổi)',
    hair: 'Tóc búi gọn lịch sự',
    outfit: 'Áo sơ mi trắng cổ chữ V, áo khoác blazer xanh navy',
    traits: 'Tự tin, dẫn chương trình câu lạc bộ Tiếng Anh',
    style: 'realistic_photography',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#DBEAFE', skin: '#FCE0CB', hair: '#1E293B', shirt: '#1E3A8A', accent: '#E0F2FE', initials: 'C05', hairStyle: 'bun', glasses: true}),
  },
  {
    id: 'char-06',
    characterCode: 'ELS-C06',
    name: 'Tuấn Kiệt',
    ageGroup: 'THPT (16–18 tuổi)',
    hair: 'Tóc ngắn gọn chải lệch',
    outfit: 'Áo sơ mi xanh ngọc nhạt',
    traits: 'Chín chắn, thích công nghệ xanh và tình nguyện',
    style: 'realistic_photography',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#CFFAFE', skin: '#F4C7A3', hair: '#1F2937', shirt: '#0891B2', accent: '#FFFFFF', initials: 'C06', hairStyle: 'short'}),
  },
  {
    id: 'char-07',
    characterCode: 'ELS-C07',
    name: 'Cô Mai',
    ageGroup: 'Giáo viên (28–35 tuổi)',
    hair: 'Tóc dài ngang vai dịu dàng',
    outfit: 'Áo dài/áo công sở màu xanh pastel',
    traits: 'Ân cần, hướng dẫn hoạt động giao tiếp lớp học',
    style: '2d_illustration',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#F0FDFA', skin: '#FCE1CE', hair: '#312E81', shirt: '#0D9488', accent: '#CCFBF1', initials: 'C07', hairStyle: 'long', glasses: true}),
  },
  {
    id: 'char-08',
    characterCode: 'ELS-C08',
    name: 'Mr. Liam',
    ageGroup: 'Giáo viên bản ngữ (30–40 tuổi)',
    hair: 'Tóc ngắn màu nâu sáng',
    outfit: 'Áo sơ mi caro xanh dương, gile xám',
    traits: 'Nhiệt huyết, dẫn các tình huống nghe Anh–Anh',
    style: '3d_cartoon',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#FEF3C7', skin: '#FBE0CE', hair: '#92400E', shirt: '#334155', accent: '#FBBF24', initials: 'C08', hairStyle: 'short'}),
  },
  {
    id: 'char-09',
    characterCode: 'ELS-C09',
    name: 'Bà Lan',
    ageGroup: 'Người lớn tuổi (60+ tuổi)',
    hair: 'Tóc bạc búi thấp phúc hậu',
    outfit: 'Áo bà ba/áo len tím nhạt ấm áp',
    traits: 'Hiền hậu, kể chuyện gia đình và văn hóa truyền thống',
    style: '2d_illustration',
    version: 1,
    referenceDataUrl: makePortraitSvgDataUrl({bg: '#F1F5F9', skin: '#F6D0B4', hair: '#64748B', shirt: '#475569', accent: '#E2E8F0', initials: 'C09', hairStyle: 'bun', glasses: true}),
  },
];
