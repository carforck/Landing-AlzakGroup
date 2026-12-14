-- Conexión en utf8mb4: sin esto el cliente mysql carga las tildes en latin1.
SET NAMES utf8mb4;

-- Las seis empresas que hoy viven en src/tenants/config.ts, copiadas tal cual.
-- INSERT IGNORE: si ya existen (mismo slug), no se tocan.

INSERT IGNORE INTO empresas
  (slug, nombre, esquema, columna_usuario, usuarios_con_ficha, geografia, edad_min, escritura, prueba,
   color_primario, color_profundo, color_acento, color_suave)
VALUES
  ('sura',     'EPS SURA',       'capulmon_sura_DB',     'usuario',  1, 1, 50, 0, 0, '#0033A0', '#001A57', '#00AEC7', '#E6F7FA'),
  ('sanitas',  'EPS Sanitas',    'capulmon_sanitas_DB',  'usuario',  1, 1, 18, 0, 0, '#0067BA', '#002F6C', '#00AEEF', '#E9F3FB'),
  ('medisinu', 'Medisinú IPS',   'capulmon_medisinu_DB', 'usuario',  1, 1, 50, 0, 0, '#0B62A0', '#002855', '#F39200', '#EAF3FA'),
  ('foscal',   'Clínica FOSCAL', 'capulmon_foscal_DB',   'username', 0, 0, 50, 0, 0, '#0052AE', '#2E3141', '#F0A000', '#EAF2FB'),
  ('biotorax', 'Biotórax',       'capulmonDB',           'username', 0, 0, 50, 0, 0, '#006E8A', '#002F45', '#2BB3C0', '#E6F4F7'),
  ('demo',     'Demo ALZAK',     'demo_capul',           'usuario',  1, 1, 50, 1, 1, '#2A7085', '#1E3A44', '#5DC3DA', '#EAF7FA');
