// Line icons for the admin pages: 24px grid, 1.75 stroke, drawn in currentColor
function Icon({ size = 18, children, className = '', ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`ad-icon ${className}`}
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconDashboard = (p) => (
  <Icon {...p}><rect x="3.5" y="3.5" width="7" height="8" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="5" rx="1.5" /><rect x="13.5" y="11.5" width="7" height="9" rx="1.5" /><rect x="3.5" y="14.5" width="7" height="6" rx="1.5" /></Icon>
);
export const IconCard = (p) => (
  <Icon {...p}><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 9.5h19" /><path d="M6.5 15h4" /></Icon>
);
export const IconGlobe = (p) => (
  <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" /></Icon>
);
export const IconUsers = (p) => (
  <Icon {...p}><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M16 5.2a3.5 3.5 0 0 1 0 6.6" /><path d="M18 14.8c1.9.7 3.2 2.5 3.5 5.2" /></Icon>
);
export const IconChat = (p) => (
  <Icon {...p}><path d="M20.5 11.5c0 4.1-3.8 7.5-8.5 7.5-1.2 0-2.3-.2-3.3-.6L3.5 20l1.4-4C4 14.7 3.5 13.2 3.5 11.5 3.5 7.4 7.3 4 12 4s8.5 3.4 8.5 7.5z" /></Icon>
);
export const IconSignOut = (p) => (
  <Icon {...p}><path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14" /><path d="M10 16.5 5.5 12 10 7.5" /><path d="M5.5 12h10" /></Icon>
);
export const IconSearch = (p) => (
  <Icon {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.4-4.4" /></Icon>
);
export const IconClose = (p) => (
  <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>
);
export const IconAlert = (p) => (
  <Icon {...p}><path d="M10.3 4.2 2.9 17.5a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4" /><path d="M12 17h.01" /></Icon>
);
export const IconLock = (p) => (
  <Icon {...p}><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></Icon>
);
export const IconDownload = (p) => (
  <Icon {...p}><path d="M12 3.5v11" /><path d="m7.5 10 4.5 4.5 4.5-4.5" /><path d="M4 19.5h16" /></Icon>
);
export const IconRefresh = (p) => (
  <Icon {...p}><path d="M20 11.5A8 8 0 0 0 6 6.4L4 8.5" /><path d="M4 4v4.5h4.5" /><path d="M4 12.5a8 8 0 0 0 14 5.1l2-2.1" /><path d="M20 20v-4.5h-4.5" /></Icon>
);
export const IconCopy = (p) => (
  <Icon {...p}><rect x="8.5" y="8.5" width="12" height="12" rx="2" /><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" /></Icon>
);
export const IconCheck = (p) => (
  <Icon {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>
);
export const IconCheckCircle = (p) => (
  <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="m8 12.3 2.8 2.7L16 9.5" /></Icon>
);
export const IconXCircle = (p) => (
  <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></Icon>
);
export const IconUserView = (p) => (
  <Icon {...p}><circle cx="10" cy="8" r="3.5" /><path d="M3.5 19.5c.6-3.3 3.1-5.3 6.5-5.3 1 0 1.9.2 2.7.5" /><circle cx="17.5" cy="16.5" r="2.5" /><path d="m19.3 18.3 1.7 1.7" /></Icon>
);
export const IconBolt = (p) => (
  <Icon {...p}><path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12l1-8z" /></Icon>
);
export const IconPhoneChat = (p) => (
  <Icon {...p}><path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5z" /><path d="M9 9.5c.3 2 1.8 3.8 4 4.6l1-1.2 1.8.8-.4 1.6c-3.5.3-7-3-7.3-6.6l1.6-.5.9 1.6-1.6.7" /></Icon>
);
export const IconPlus = (p) => (
  <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>
);
export const IconArrowRight = (p) => (
  <Icon {...p}><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></Icon>
);
export const IconExternal = (p) => (
  <Icon {...p}><path d="M14 4.5h5.5V10" /><path d="M19.5 4.5 11 13" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></Icon>
);
export const IconWallet = (p) => (
  <Icon {...p}><path d="M19 7.5V6a2 2 0 0 0-2-2H5.5A2.5 2.5 0 0 0 3 6.5v11A2.5 2.5 0 0 0 5.5 20H19a2 2 0 0 0 2-2v-8.5a2 2 0 0 0-2-2H5.5A2.5 2.5 0 0 1 3 5" /><circle cx="16.5" cy="13.75" r="1.25" /></Icon>
);
export const IconPercent = (p) => (
  <Icon {...p}><path d="M18.5 5.5l-13 13" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></Icon>
);
export const IconClock = (p) => (
  <Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icon>
);
export const IconKey = (p) => (
  <Icon {...p}><circle cx="8" cy="15" r="4.5" /><path d="m11.2 11.8 8.8-8.8" /><path d="m16.5 6.5 2.5 2.5" /><path d="m14 9 2 2" /></Icon>
);
export const IconEye = (p) => (
  <Icon {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></Icon>
);
export const IconEyeOff = (p) => (
  <Icon {...p}><path d="M3 3l18 18" /><path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8" /><path d="M6.6 6.7C4 8.4 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.4-.6 4.7-1.4" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></Icon>
);
export const IconShield = (p) => (
  <Icon {...p}><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6L12 3z" /><path d="m9 12 2.2 2.2L15.5 10" /></Icon>
);
export const IconMail = (p) => (
  <Icon {...p}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m3.5 7 8.5 6 8.5-6" /></Icon>
);
export const IconArrowLeft = (p) => (
  <Icon {...p}><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></Icon>
);
export const IconTrash = (p) => (
  <Icon {...p}><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" /><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /></Icon>
);
export const IconRestore = (p) => (
  <Icon {...p}><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3 4v4.5h4.5" /></Icon>
);
export const IconSend = (p) => (
  <Icon {...p}><path d="M21 3 10.5 13.5" /><path d="M21 3 14.5 21l-4-7.5L3 9.5 21 3z" /></Icon>
);
export const IconChevronDown = (p) => (
  <Icon {...p}><path d="m6 9 6 6 6-6" /></Icon>
);
export const IconBell = (p) => (
  <Icon {...p}><path d="M6 9.5a6 6 0 0 1 12 0c0 4.5 1.8 6 1.8 6H4.2S6 14 6 9.5z" /><path d="M10 19a2 2 0 0 0 4 0" /></Icon>
);
export const IconPhone = (p) => (
  <Icon {...p}><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M11 18.5h2" /></Icon>
);
