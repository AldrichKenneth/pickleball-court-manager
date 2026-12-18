// The one style for a screen's or tab's intro line: what the list shows, or what to do with it.
// Wide enough to stay on one line on laptops and desktops; it wraps naturally on tablets and phones.
export default function Intro({ className = 'mb-4', children, ...props }) {
  return (
    <p className={`max-w-[60rem] text-sm text-slate-600 ${className}`} {...props}>
      {children}
    </p>
  );
}
