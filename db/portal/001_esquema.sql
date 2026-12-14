-- Conexión en utf8mb4: sin esto el cliente mysql carga las tildes en latin1.
SET NAMES utf8mb4;

-- Base central del portal CAPULMON (fase 3: panel de administración).
--
-- Vive aparte de las bases de los clientes: aquí sólo hay empresas, personas,
-- a qué empresa pertenece cada una y con qué rol, y el registro de cambios.
-- Ningún dato de pacientes.
--
-- Se aplica igual en el MySQL local de desarrollo (podman) y, cuando se
-- apruebe, en el servidor real. Es idempotente: puede correrse dos veces.

CREATE TABLE IF NOT EXISTS empresas (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug            VARCHAR(40)  NOT NULL,
  nombre          VARCHAR(120) NOT NULL,
  -- Esquema MySQL con los datos de la empresa (una base por cliente).
  esquema         VARCHAR(64)  NOT NULL,
  -- Generación de la tabla `users` de Shiny: primera (`username`) o segunda (`usuario`).
  columna_usuario ENUM('usuario', 'username') NOT NULL DEFAULT 'usuario',
  usuarios_con_ficha TINYINT(1) NOT NULL DEFAULT 1,
  geografia       TINYINT(1)   NOT NULL DEFAULT 1,
  edad_min        TINYINT UNSIGNED NOT NULL DEFAULT 50,
  -- Si el portal puede guardar encuestas en su base.
  escritura       TINYINT(1)   NOT NULL DEFAULT 0,
  -- La empresa de prueba no cuenta en los listados globales.
  prueba          TINYINT(1)   NOT NULL DEFAULT 0,
  activa          TINYINT(1)   NOT NULL DEFAULT 1,
  color_primario  CHAR(7)      NOT NULL DEFAULT '#0B62A0',
  color_profundo  CHAR(7)      NOT NULL DEFAULT '#002855',
  color_acento    CHAR(7)      NOT NULL DEFAULT '#00AEC7',
  color_suave     CHAR(7)      NOT NULL DEFAULT '#EAF3FA',
  creado_en       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_empresas_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS usuarios (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- Identificador de ingreso, único en toda la plataforma. Se guarda en minúsculas.
  correo          VARCHAR(190) NOT NULL,
  nombre          VARCHAR(120) NOT NULL,
  -- scrypt con sal (formato en src/lib/claves.ts), o el sha256 sin sal que
  -- traen los usuarios migrados de Shiny, que se rehace al primer ingreso.
  clave_hash      VARCHAR(255) NULL,
  clave_tipo      ENUM('scrypt', 'sha256_heredado') NULL,
  debe_cambiar_clave TINYINT(1) NOT NULL DEFAULT 1,
  -- Rol sobre toda la plataforma, sólo para gente de ALZAK. NULL = ninguno.
  rol_plataforma  ENUM('superadmin', 'soporte') NULL,
  activo          TINYINT(1)   NOT NULL DEFAULT 1,
  ultimo_ingreso  DATETIME     NULL,
  creado_en       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_usuarios_correo (correo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- A qué empresas pertenece cada persona y con qué rol en cada una.
CREATE TABLE IF NOT EXISTS membresias (
  usuario_id  INT UNSIGNED NOT NULL,
  empresa_id  INT UNSIGNED NOT NULL,
  rol         ENUM('admin', 'supervisor', 'encuestador') NOT NULL,
  creado_en   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (usuario_id, empresa_id),
  KEY ix_membresias_empresa (empresa_id),
  CONSTRAINT fk_membresias_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT fk_membresias_empresa FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Quién cambió qué. Sólo se inserta: el panel no borra ni edita filas aquí.
CREATE TABLE IF NOT EXISTS auditoria (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fecha        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actor        VARCHAR(190) NOT NULL,
  accion       VARCHAR(60)  NOT NULL,
  objeto_tipo  ENUM('empresa', 'usuario', 'membresia') NOT NULL,
  objeto_id    INT UNSIGNED NULL,
  resumen      VARCHAR(255) NOT NULL,
  detalle      JSON NULL,
  KEY ix_auditoria_fecha (fecha),
  KEY ix_auditoria_objeto (objeto_tipo, objeto_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
