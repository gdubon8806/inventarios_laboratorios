import test from 'node:test';
import assert from 'node:assert/strict';
import { nombreMiniatura, rutaMiniaturaDe, urlTarjeta } from './miniatura.js';

test('nombre y ruta de la miniatura (misma carpeta, prefijo)', () => {
  assert.equal(nombreMiniatura('foto.jpg_123.jpg'), 'miniatura_foto.jpg_123.jpg');
  assert.equal(nombreMiniatura(''), '');
  assert.equal(rutaMiniaturaDe('images/foto.jpg_123.jpg'), 'images/miniatura_foto.jpg_123.jpg');
});

test('no hay miniatura de una miniatura ni de rutas raras', () => {
  assert.equal(rutaMiniaturaDe('images/miniatura_x.jpg'), null);
  assert.equal(rutaMiniaturaDe('otra/x.jpg'), null);
  assert.equal(rutaMiniaturaDe('images/a/b.jpg'), null);
  assert.equal(rutaMiniaturaDe(''), null);
});

test('las tarjetas usan la miniatura si existe; las fotos viejas, la grande', () => {
  assert.equal(urlTarjeta({ imgurl: 'g', imgThumbUrl: 'm' }), 'm');
  assert.equal(urlTarjeta({ imgurl: 'g' }), 'g');
  assert.equal(urlTarjeta({ imgurl: 'g', imgThumbUrl: '' }), 'g');
  assert.equal(urlTarjeta(null), '');
});
