import { EmbedNav } from "./embed-nav";
import { Sidebar } from "./sidebar";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Uplight Labs signature gradient bar (Labs supplies its own when this app is framed there). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/top-gradient.png"
        alt=""
        aria-hidden="true"
        className="app-sidebar block h-[10px] w-full shrink-0 object-cover"
      />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <EmbedNav />
          {children}
        </div>
      </div>
    </div>
  );
}
