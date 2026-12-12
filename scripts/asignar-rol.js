#!/usr/bin/env node
/* eslint-disable no-console */
// Muestra o cambia el rol de una cuenta (custom claim `role`, el que leen hooks/useRole.js y firestore.rules).
//
//   node scripts/asignar-rol.js --email=correo@ejemplo.com                       -> solo muestra el rol actual
//   node scripts/asignar-rol.js --email=correo@ejemplo.com --rol=admin           -> dice qué cambiaría, sin cambiar nada
//   node scripts/asignar-rol.js --email=correo@ejemplo.com --rol=admin --apply   -> lo cambia
//   --rol=ninguno quita el rol (la cuenta queda como invitado)
//
// Requiere credenciales de una cuenta de servicio:
//   set GOOGLE_APPLICATION_CREDENTIALS=ruta\a\serviceAccountKey.json
// La persona debe cerrar sesión y volver a entrar para que el cambio se note.

const ROLES = ['admin', 'ninguno'];

async function main() {
  const args = process.argv.slice(2);
  const val = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3).trim();
  const email = val('email');
  const rol = val('rol');
  if (!email || (rol !== undefined && !ROLES.includes(rol))) {
    throw new Error(`Uso: node scripts/asignar-rol.js --email=<correo> [--rol=${ROLES.join('|')}] [--apply]`);
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('Falta GOOGLE_APPLICATION_CREDENTIALS (ruta al JSON de la cuenta de servicio).');
  }
  const admin = require('firebase-admin');
  admin.initializeApp();
  const auth = admin.auth();
  const usuario = await auth.getUserByEmail(email);
  const claims = usuario.customClaims ?? {};
  console.log(`${email}: rol actual = ${claims.role ?? 'ninguno (invitado)'}`);
  if (rol === undefined) return;
  if ((claims.role ?? 'ninguno') === rol) { console.log('Ya tiene ese rol: no hay nada que cambiar.'); return; }
  if (!args.includes('--apply')) { console.log(`Pasaría a: ${rol}. No se cambió nada; agrega --apply para aplicarlo.`); return; }
  const { role: _anterior, ...otros } = claims; // se conservan los demás claims
  await auth.setCustomUserClaims(usuario.uid, rol === 'ninguno' ? otros : { ...otros, role: rol });
  console.log(`Listo: rol = ${rol}. Debe cerrar sesión y volver a entrar.`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
