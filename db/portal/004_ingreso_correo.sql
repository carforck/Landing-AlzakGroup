-- Conexión en utf8mb4: sin esto el cliente mysql carga las tildes en latin1.
SET NAMES utf8mb4;

-- Ingreso por correo (fase 4): sesiones en base, tokens de un solo uso,
-- límite de intentos persistente, vínculo con las cuentas de Shiny y el
-- buzón de correos locales.
--
-- Todo vive en la base central (alzak_portal). Las bases de los clientes no
-- se tocan: el puente desde Shiny sólo LEE su tabla `users`.
--
-- Idempotente: puede correrse dos veces.

-- ── usuarios.correo_verificado_en ───────────────────────────────────────
-- MySQL 8.0 no tiene ADD COLUMN IF NOT EXISTS: se consulta information_schema
-- y se arma la sentencia sólo si la columna falta.
SET @falta := (SELECT COUNT(*) = 0 FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'correo_verificado_en');
SET @sql := IF(@falta,
  'ALTER TABLE usuarios ADD COLUMN correo_verificado_en DATETIME NULL AFTER correo',
  'DO 0');
PREPARE s FROM @sql;
EXECUTE s;
DEALLOCATE PREPARE s;

-- ── Sesiones ────────────────────────────────────────────────────────────
-- La cookie lleva un token opaco aleatorio; aquí sólo su sha256. Quien lea
-- esta tabla no puede reconstruir una cookie válida.
CREATE TABLE IF NOT EXISTS sesiones (
  id               CHAR(64)     NOT NULL PRIMARY KEY,
  usuario_id       INT UNSIGNED NOT NULL,
  -- Empresa activa. NULL mientras la persona elige empresa (varias o rol ALZAK).
  empresa_id       INT UNSIGNED NULL,
  creada           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expira           DATETIME     NOT NULL,
  ultima_actividad DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Cerrar sesión, cambiar o restablecer la clave: la fila queda (rastro), revocada.
  revocada_en      DATETIME     NULL,
  ip               VARCHAR(45)  NULL,
  agente           VARCHAR(255) NULL,
  KEY ix_sesiones_usuario (usuario_id, revocada_en),
  KEY ix_sesiones_expira (expira),
  CONSTRAINT fk_sesiones_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT fk_sesiones_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ── Tokens de un solo uso ───────────────────────────────────────────────
-- recuperar:        enlace para restablecer la contraseña (30 min).
-- invitar:          enlace de invitación para crear la contraseña (72 h).
-- verificar_correo: código de 6 dígitos del puente desde Shiny (10 min, 5 intentos).
-- puente:           paso intermedio tras validar la clave de Shiny (20 min); en
--                   `datos` guarda las empresas validadas y la clave ya en scrypt.
-- Nunca se guarda el token ni el código en claro: sólo su hash.
CREATE TABLE IF NOT EXISTS tokens (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  hash        CHAR(64)     NOT NULL,
  tipo        ENUM('recuperar', 'invitar', 'verificar_correo', 'puente') NOT NULL,
  usuario_id  INT UNSIGNED NULL,
  correo      VARCHAR(190) NULL,
  datos       JSON         NULL,
  intentos    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expira      DATETIME     NOT NULL,
  usado_en    DATETIME     NULL,
  creado      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tokens_hash (hash),
  KEY ix_tokens_usuario (usuario_id, tipo),
  KEY ix_tokens_expira (expira),
  CONSTRAINT fk_tokens_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ── Límite de intentos ──────────────────────────────────────────────────
-- Persistente y compartido entre instancias (el freno en memoria no lo era).
-- `llave` es la cuenta tecleada (en minúsculas), la IP o el correo al que se
-- envía algo. Se purgan las filas de más de un día.
CREATE TABLE IF NOT EXISTS intentos_ingreso (
  id      BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  llave   VARCHAR(200) NOT NULL,
  tipo    ENUM('cuenta', 'ip', 'envio') NOT NULL,
  exito   TINYINT(1)   NOT NULL DEFAULT 0,
  fecha   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_intentos_llave (tipo, llave, fecha),
  KEY ix_intentos_fecha (fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ── Vínculo con la cuenta de Shiny ──────────────────────────────────────
-- Una fila por (esquema, usuario de Shiny) migrado. Con ella el login viejo
-- deja de valer para esa cuenta y se le indica entrar con su correo.
CREATE TABLE IF NOT EXISTS origen_shiny (
  usuario_id     INT UNSIGNED NOT NULL,
  esquema        VARCHAR(64)  NOT NULL,
  -- Binaria: Shiny distingue mayúsculas en el usuario ("Juan" y "juan" son dos cuentas).
  usuario_shiny  VARCHAR(100) COLLATE utf8mb4_bin NOT NULL,
  rol_shiny      VARCHAR(20)  NULL,
  migrado_en     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_origen_shiny (esquema, usuario_shiny),
  KEY ix_origen_usuario (usuario_id),
  CONSTRAINT fk_origen_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ── Correos salientes ───────────────────────────────────────────────────
-- En local (modo 'local') guarda el mensaje completo para el buzón de
-- /acceso/buzon-local, que sólo existe en `next dev`. En producción sólo
-- queda el rastro (destinatario, asunto, estado): el cuerpo lleva enlaces de
-- un solo uso y no debe quedar en la base.
CREATE TABLE IF NOT EXISTS correos_salientes (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  para       VARCHAR(190) NOT NULL,
  asunto     VARCHAR(255) NOT NULL,
  tipo       VARCHAR(40)  NOT NULL,
  modo       ENUM('local', 'resend', 'retenido') NOT NULL,
  estado     ENUM('guardado', 'enviado', 'error') NOT NULL,
  texto      MEDIUMTEXT   NULL,
  html       MEDIUMTEXT   NULL,
  proveedor_id VARCHAR(100) NULL,
  error      VARCHAR(500) NULL,
  creado     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_correos_creado (creado),
  KEY ix_correos_para (para)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
