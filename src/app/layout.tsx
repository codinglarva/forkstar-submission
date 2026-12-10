import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "포크스타 | Forkstar",
  description: "친구가 저장한 맛집을 보고, 가고 싶은 곳을 내 목록에 담아보세요.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <a className="skip-link" href="#main-content">
          본문으로 이동 <span lang="en">Skip to content</span>
        </a>
        <header className="site-header">
          <div className="site-header-inner">
            <Link className="brand" href="/">
              <span className="brand-mark" aria-hidden="true"><i /></span>
              <span className="brand-name">
                포크스타 <span lang="en">Forkstar</span>
              </span>
            </Link>
            <nav className="site-nav" aria-label="주 메뉴 / Main navigation">
              <Link className="nav-map" href="/">
                공개 지도 <span lang="en">Public map</span>
              </Link>
              <Link className="nav-saved" href="/saved">
                내 목록 <span lang="en">My list</span>
              </Link>
            </nav>
          </div>
        </header>
        <main id="main-content" className="site-main" tabIndex={-1}>
          {children}
        </main>
      </body>
    </html>
  );
}
