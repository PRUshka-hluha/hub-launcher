import type { ReactNode } from "react";

interface IconProps {
  size?: number;
  className?: string;
  filled?: boolean;
}

function svg(
  size: number,
  className: string | undefined,
  children: ReactNode,
  filled = false,
) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconPlay = ({ size = 16, className }: IconProps) =>
  svg(size, className, <path d="M8 5.5v13l10-6.5-10-6.5Z" />, true);

export const IconStop = ({ size = 16, className }: IconProps) =>
  svg(size, className, <rect x="6.5" y="6.5" width="11" height="11" rx="2" />, true);

export const IconStar = ({ size = 16, className, filled }: IconProps) =>
  svg(
    size,
    className,
    <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8L12 3.6Z" />,
    filled,
  );

export const IconPlus = ({ size = 16, className }: IconProps) =>
  svg(size, className, <path d="M12 5v14M5 12h14" />);

export const IconSearch = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>,
  );

export const IconSettings = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.98 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.62 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.98a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.62a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.7a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.38 9v.03a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
    </>,
  );

export const IconMore = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <circle cx="5" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="19" cy="12" r="1" fill="currentColor" />
    </>,
  );

export const IconFolder = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h4l2 2.5h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10.5Z" />,
  );

export const IconApp = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9h17" />
      <path d="M7 6.8h.01M9.5 6.8h.01" />
    </>,
  );

export const IconCheck = ({ size = 16, className }: IconProps) =>
  svg(size, className, <path d="M5 12.5l4.5 4.5L19 7.5" />);

export const IconTrash = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" />
      <path d="M6.5 7l.8 11a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </>,
  );

export const IconPencil = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" />
      <path d="M13.5 6.5l3 3" />
    </>,
  );

export const IconX = ({ size = 16, className }: IconProps) =>
  svg(size, className, <path d="M6 6l12 12M18 6L6 18" />);

export const IconChevronUp = ({ size = 14, className }: IconProps) =>
  svg(size, className, <path d="M6 14l6-6 6 6" />);

export const IconChevronDown = ({ size = 14, className }: IconProps) =>
  svg(size, className, <path d="M6 10l6 6 6-6" />);

export const IconClock = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>,
  );

export const IconTag = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M4 11.5V5a1 1 0 0 1 1-1h6.5L20 12.5a1.5 1.5 0 0 1 0 2.1l-5.4 5.4a1.5 1.5 0 0 1-2.1 0L4 11.5Z" />
      <circle cx="8" cy="8" r="1.2" fill="currentColor" />
    </>,
  );

export const IconNote = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M5 4.5h14v15H5z" />
      <path d="M8.5 9h7M8.5 12.5h7M8.5 16h4" />
    </>,
  );

export const IconCopy = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </>,
  );

export const IconArrowUpRight = ({ size = 16, className }: IconProps) =>
  svg(size, className, <path d="M7 17L17 7M9 7h8v8" />);

export const IconDatabase = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.5" />
      <path d="M5 6v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" />
      <path d="M5 12v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6" />
    </>,
  );

export const IconLayers = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M12 3.5l8.5 4.5L12 12.5 3.5 8 12 3.5Z" />
      <path d="M4 12.5L12 17l8-4.5" />
      <path d="M4 16.5L12 21l8-4.5" />
    </>,
  );

export const IconTerminal = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M7.5 9.5l3 2.5-3 2.5" />
      <path d="M12.5 14.5h4" />
    </>,
  );

export const IconPower = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M12 3.5v8" />
      <path d="M7 6.2a7.5 7.5 0 1 0 10 0" />
    </>,
  );

export const IconShield = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M12 3.5l7 2.8v5.2c0 4.3-3 7.2-7 8.9-4-1.7-7-4.6-7-8.9V6.3l7-2.8Z" />
      <path d="M9 12l2 2 4-4" />
    </>,
  );

export const IconStorage = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M3.5 12.5h17" />
      <path d="M7 16.5h.01M11 16.5h3" />
    </>,
  );

export const IconUpload = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M12 16V4.5" />
      <path d="M7.5 9L12 4.5 16.5 9" />
      <path d="M4.5 15v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    </>,
  );

export const IconFile = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M6 3.5h7l5 5v12H6v-17Z" />
      <path d="M13 3.5v5h5" />
    </>,
  );

export const IconEye = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.5" />
    </>,
  );

export const IconRefresh = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M20 11a8 8 0 0 0-14.9-3" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.9 3" />
      <path d="M20 20v-4h-4" />
    </>,
  );

export const IconShare = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <circle cx="6" cy="12" r="2.4" />
      <circle cx="18" cy="6" r="2.4" />
      <circle cx="18" cy="18" r="2.4" />
      <path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" />
    </>,
  );

export const IconList = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
      <path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />
    </>,
  );

export const IconGrid = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
    </>,
  );

export const IconBook = ({ size = 16, className }: IconProps) =>
  svg(
    size,
    className,
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21V5.5Z" />
      <path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20" />
      <path d="M8 7h7" />
    </>,
  );
