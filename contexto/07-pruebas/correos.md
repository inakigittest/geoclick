# Correos de GeoClick! en Supabase

Supabase envía los correos de la cuenta (recuperar la contraseña, confirmar el correo) con plantillas que trae en inglés.
Estos son los textos en español para pegar en el panel. Las variables entre `{{ }}` las reemplaza Supabase; no se tocan.

## 1. Enviar desde Gmail (SMTP)

*Authentication → Emails → SMTP Settings → Enable custom SMTP* (en algunas versiones: *Project Settings → Authentication*):

| Campo | Valor |
|---|---|
| Sender email | `geoclickoficial@gmail.com` |
| Sender name | `GeoClick!` |
| Host | `smtp.gmail.com` |
| Port | `465` |
| Username | `geoclickoficial@gmail.com` |
| Password | la contraseña de aplicación de Google (16 letras, sin espacios); la pega el autor, nadie más la ve |

La contraseña de aplicación se crea en <https://myaccount.google.com/apppasswords> con la verificación en 2 pasos
activada; en una cuenta recién creada Google puede tardar en ofrecer la opción.

## 2. Adónde vuelve el enlace

*Authentication → URL Configuration*:

- **Site URL:** `https://geoclick-three.vercel.app`
- **Redirect URLs** (agregar): `https://geoclick-three.vercel.app/restablecer-clave` (recuperar la contraseña) y
  `https://geoclick-three.vercel.app/confirmar-cuenta` (confirmar el correo); para probar en local, las mismas con
  `http://localhost:5173`.

Sin esas entradas, Supabase manda el enlace a la portada en vez de a la página que corresponde.

## 3. Plantilla «Reset Password» (recuperar la contraseña)

*Authentication → Emails → Templates → Reset Password*

**Subject:**

```
Elige una contraseña nueva para GeoClick!
```

**Message body:**

```html
<h2>Elige una contraseña nueva</h2>
<p>Pediste cambiar la contraseña de tu cuenta de GeoClick! ({{ .Email }}).</p>
<p><a href="{{ .ConfirmationURL }}">Elegir mi contraseña nueva</a></p>
<p>El enlace dura una hora y sirve una sola vez. Si no lo pediste, ignora este correo: tu contraseña no cambia.</p>
<p>— GeoClick!</p>
```

## 4. Plantilla «Confirm signup» (verificar el correo al crear la cuenta)

Para cuando se active *Confirm email* (*Authentication → Sign In / Providers → Email → Confirm email*). El enlace
abre `/confirmar-cuenta`, que lleva a pagar el paquete x.

*Authentication → Emails → Templates → Confirm signup*

**Subject:**

```
Confirma tu correo en GeoClick!
```

**Message body:**

```html
<h2>Confirma tu correo</h2>
<p>Gracias por crear tu cuenta en GeoClick! con {{ .Email }}.</p>
<p><a href="{{ .ConfirmationURL }}">Confirmar mi correo</a></p>
<p>Después de confirmarlo, ingresa y paga el paquete x para activar la cuenta con sus 100 créditos.</p>
<p>Si no creaste esta cuenta, ignora este correo.</p>
<p>— GeoClick!</p>
```
