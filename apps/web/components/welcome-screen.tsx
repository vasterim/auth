"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { getCurrentUser, logout, type User } from "@/lib/api";

import { Brand } from "./brand";
import { ArrowIcon } from "./icons";

export function WelcomeScreen() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;
    void getCurrentUser()
      .then((currentUser) => {
        if (!active) return;
        if (!currentUser) router.replace("/");
        else setUser(currentUser);
      })
      .catch(() => {
        if (active) router.replace("/");
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    setLeaving(true);
    setLogoutError("");
    try {
      await logout();
      router.replace("/");
      router.refresh();
    } catch {
      setLogoutError("Çıkış yapılamadı. Tekrar deneyin.");
      setLeaving(false);
    }
  }

  if (!user) {
    return (
      <main className="loading-page" aria-label="Oturum kontrol ediliyor">
        <span>OTURUM</span>
      </main>
    );
  }

  return (
    <main className="welcome-page">
      <header className="site-header">
        <Brand />
        <div className="logout-area">
          <span role="alert" aria-live="polite">{logoutError}</span>
          <button className="logout-button" type="button" onClick={handleLogout} disabled={leaving}>
            <span>{leaving ? "Çıkılıyor" : "Çıkış yap"}</span>
            <ArrowIcon />
          </button>
        </div>
      </header>

      <section className="welcome-layout">
        <span className="section-number">02 / 02</span>
        <div className="welcome-copy">
          <p>Oturum açıldı</p>
          <h1>Hoş geldin.</h1>
          <strong>{user.name}</strong>
        </div>

        <dl className="session-data">
          <div>
            <dt>Hesap</dt>
            <dd>{user.name}</dd>
          </div>
          <div>
            <dt>E-posta</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Durum</dt>
            <dd><span className="status-dot" />Aktif</dd>
          </div>
        </dl>
      </section>

      <footer className="site-footer">
        <span>Oturum açık</span>
        <span>2026</span>
      </footer>
    </main>
  );
}
