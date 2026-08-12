# Hakkında

Next.js ve Fastify ile hazırlanmış bir demo kayıt/giriş uygulaması. Kullanıcılar ve
oturumlar APIde tutrulur

## Çalıştırmak için

Node.js 22 veya üzeri gerekir.

```bash
npm install
npm run dev
```



## Komutlar

```bash
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
npm run check
```

## logic

- Kayıt, giriş, oturum kontrolü ve çıkış
- En az 8 karakter parola
- Argon2id parola özeti
- HttpOnly ve SameSite cookie
- İmzalı CSRF doğrulaması
- Origin kontrolü ve hız sınırlaması
- Zod istek doğrulaması

Bu sürüm yerel kullanım içindir.

## Lisans

MIT
