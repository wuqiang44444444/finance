"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const LINKS = [
  { href: "/", label: "今日简报" },
  { href: "/holdings", label: "我的持仓" },
  { href: "/opportunities", label: "新机会" },
  { href: "/history", label: "历史日报" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [viewer, setViewer] = useState<string>("");

  useEffect(() => {
    fetch("/api/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.name) setViewer(data.simulated ? `${data.name}（本地预览）` : data.name);
      })
      .catch(() => undefined);
  }, []);

  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" className="brand">
          <strong>仓析</strong>
          <span>美股持仓日报</span>
        </Link>
        <nav className="nav">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={pathname === link.href ? "active" : ""}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="viewer">{viewer}</div>
      </header>
      <div>{children}</div>
      <footer className="footer">
        行情来自 Yahoo Finance 公开延迟数据，通常延迟约 15 分钟。分析由规则模型生成，仅供研究参考，不构成投资建议。
        每个美东交易日首次打开时会生成当日简报；修改持仓后会重新计算。
      </footer>
    </div>
  );
}
