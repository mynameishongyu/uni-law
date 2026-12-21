// Lucide 1.8.0，许可见 public/icons/LUCIDE-LICENSE.txt。所有图形随扩展打包。
const icons = {
  History: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4 0v5l3 2"/></>,
  Trash: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></>,
  Close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  Settings2:
    <><path d="M14 17H5"/><path d="M19 7h-9"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/></>,
  Play: <><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/></>,
  Pause: <><rect x="14" y="3" width="5" height="18" rx="1"/><rect x="5" y="3" width="5" height="18" rx="1"/></>,
  Square: <><rect width="18" height="18" x="3" y="3" rx="2"/></>,
  ChevronDown: <><path d="m6 9 6 6 6-6"/></>,
  RotateCcw: <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></>,
};

export function Icon({ name }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]}
    </svg>
  );
}

export function Owl() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="4 4 120 120" aria-hidden="true">
      <path fill="#fff" fillRule="evenodd" d="M11 14L31 28C44 28 56 34 64 43C72 34 84 28 97 28L117 14Q117 29 112 42C117 49 120 57 120 66C120 83 109 97 92 101C79 104 71 108 64 114C57 108 49 104 36 101C19 97 8 83 8 66C8 57 11 49 16 42Q11 29 11 14ZM22 66a18 18 0 1 0 36 0a18 18 0 1 0-36 0ZM70 66a18 18 0 1 0 36 0a18 18 0 1 0-36 0Z"/>
      <path fill="#00b78d" d="M64 77L73 86L64 101L55 86Z"/>
    </svg>
  );
}
