"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useState } from "react";

import { ApiError, getCurrentUser, login, register } from "@/lib/api";

import { Brand } from "./brand";
import { ArrowIcon, EyeIcon } from "./icons";

type Mode = "login" | "register";

export function AuthScreen() {
  const router = useRouter();
  const descriptionId = useId();
  const [mode, setMode] = useState<Mode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void getCurrentUser()
      .then((user) => {
        if (active && user) router.replace("/welcome");
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  function selectMode(nextMode: Mode) {
    setMode(nextMode);
    setMessage("");
    setFieldErrors({});
    setShowPassword(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");
    setFieldErrors({});

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");

    try {
      if (mode === "register") {
        await register({
          name: String(form.get("name") ?? ""),
          email,
          password,
        });
      } else {
        await login({ email, password });
      }
      router.replace("/welcome");
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError) {
        setMessage(error.message);
        setFieldErrors(error.fields);
      } else {
        setMessage("Bağlantı kurulamadı. Tekrar deneyin.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isLogin = mode === "login";

  return (
    <main className="auth-page">
      <header className="site-header">
        <Brand />
        <span>coook iyi auth</span>
      </header>

      <section className="auth-layout" aria-busy={checkingSession}>
        <div className="auth-title">
          <span className="section-number">01 / 02</span>
          <h1>
            {isLogin ? (
              <>
                Kaldığın
                <br />
                yerden.
              </>
            ) : (
              <>
                İlk adım
                <br />
                burada.
              </>
            )}
          </h1>
          <p>{isLogin ? "Hesap bilgilerinle devam et." : "Hesabını birkaç saniyede aç."}</p>
        </div>

        <div className="auth-entry">
          <nav className="mode-switch" aria-label="Hesap işlemi">
            <button
              type="button"
              aria-current={isLogin ? "page" : undefined}
              onClick={() => selectMode("login")}
            >
              Giriş
            </button>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              aria-current={!isLogin ? "page" : undefined}
              onClick={() => selectMode("register")}
            >
              Kayıt
            </button>
          </nav>

          <header className="form-header">
            <span>{isLogin ? "Mevcut hesap" : "Yeni hesap"}</span>
            <h2>{isLogin ? "Giriş yap" : "Kayıt ol"}</h2>
            <p id={descriptionId}>
              {isLogin ? "E-posta ve parola gerekli." : "Tüm alanlar zorunlu."}
            </p>
          </header>

          <form className="auth-form" onSubmit={handleSubmit} aria-describedby={descriptionId}>
            {!isLogin && (
              <label className="field">
                <span className="field-number">01</span>
                <span className="field-body">
                  <span className="field-label">Ad ve soyad</span>
                  <input
                    name="name"
                    type="text"
                    autoComplete="name"
                    minLength={2}
                    maxLength={50}
                    required
                    aria-invalid={Boolean(fieldErrors.name)}
                  />
                  {fieldErrors.name && <small>{fieldErrors.name}</small>}
                </span>
              </label>
            )}

            <label className="field">
              <span className="field-number">{isLogin ? "01" : "02"}</span>
              <span className="field-body">
                <span className="field-label">E-posta</span>
                <input
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  aria-invalid={Boolean(fieldErrors.email)}
                />
                {fieldErrors.email && <small>{fieldErrors.email}</small>}
              </span>
            </label>

            <label className="field">
              <span className="field-number">{isLogin ? "02" : "03"}</span>
              <span className="field-body">
                <span className="field-label">
                  Parola
                  {!isLogin && <em>En az 8 karakter</em>}
                </span>
                <span className="password-control">
                  <input
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={isLogin ? "current-password" : "new-password"}
                    minLength={isLogin ? 1 : 8}
                    maxLength={128}
                    required
                    aria-invalid={Boolean(fieldErrors.password)}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Parolayı gizle" : "Parolayı göster"}
                  >
                    <EyeIcon hidden={showPassword} />
                  </button>
                </span>
                {fieldErrors.password && <small>{fieldErrors.password}</small>}
              </span>
            </label>

            <div className="form-message" role="alert" aria-live="polite">
              {message}
            </div>

            <button className="submit-button" type="submit" disabled={submitting || checkingSession}>
              <span>{submitting ? "Bekleyin" : isLogin ? "Devam et" : "Hesabı aç"}</span>
              <ArrowIcon />
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
