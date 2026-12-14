// Iconos de la barra, dibujados aquí: son pocos y así no hace falta una librería.
import type { ReactNode } from 'react';

const icon = (children: ReactNode) =>
  function Icon() {
    return (
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
        {children}
      </svg>
    );
  };

export const GameIcon = icon(
  <>
    <rect x="2" y="7" width="20" height="11" rx="5" />
    <path d="M7 10.5v4M5 12.5h4M15.5 13.5h.01M18 11.5h.01" />
  </>,
);
export const SpeedIcon = icon(
  <>
    <path d="M4.5 18a9 9 0 1 1 15 0" />
    <path d="m12 14 4-5" />
  </>,
);
export const SoundIcon = icon(
  <>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
    <path d="M15.5 9.5a4 4 0 0 1 0 5M18.5 7a8 8 0 0 1 0 10" />
  </>,
);
export const MutedIcon = icon(
  <>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
    <path d="m16 9.5 5 5M21 9.5l-5 5" />
  </>,
);
export const FullscreenIcon = icon(<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />);
export const SizeIcon = icon(<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />);
export const SplitIcon = icon(
  <>
    <rect x="4" y="3" width="16" height="10" rx="1.5" />
    <rect x="7" y="16" width="10" height="5" rx="1.5" />
  </>,
);
export const LayoutIcon = icon(
  <>
    <rect x="3" y="5" width="8.5" height="14" rx="1.5" />
    <rect x="12.5" y="5" width="8.5" height="14" rx="1.5" />
  </>,
);
export const ScreensIcon = icon(
  <>
    <rect x="5" y="2.5" width="14" height="8.5" rx="1.5" />
    <rect x="5" y="13" width="14" height="8.5" rx="1.5" />
  </>,
);
export const ColumnIcon = icon(
  <>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16" />
  </>,
);
export const SwapIcon = icon(<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />);
export const StateIcon = icon(
  <>
    <path d="M14.5 5h-5L7.5 8H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2.5z" />
    <circle cx="12" cy="13" r="3" />
  </>,
);
export const ClockIcon = icon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>,
);
export const UndoIcon = icon(<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />);

export const SettingsIcon = icon(
  <>
    <path d="M4 6h9M19 6h1M4 12h2M12 12h8M4 18h7M17 18h3" />
    <circle cx="16" cy="6" r="2.5" />
    <circle cx="9" cy="12" r="2.5" />
    <circle cx="14" cy="18" r="2.5" />
  </>,
);
