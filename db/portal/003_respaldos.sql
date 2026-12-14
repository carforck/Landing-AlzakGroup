-- Conexión en utf8mb4: sin esto el cliente mysql carga las tildes en latin1.
SET NAMES utf8mb4;

-- Registro de copias de seguridad de las bases de los centros (CAPULMON).
--
-- Una fila por copia, sea la del respaldo automático (scripts/respaldo-nocturno.mjs)
-- o una descarga manual desde /admin/respaldos. Aquí sólo queda el rastro:
-- cuándo, de qué esquema, cuánto pesó y si salió bien. El contenido de la
-- copia (datos de pacientes) nunca entra en esta base.
--
-- Idempotente: puede correrse dos veces.

CREATE TABLE IF NOT EXISTS respaldos (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- NULL si la empresa se borró después (no se borran, pero no se ata la historia a eso).
  empresa_id  INT UNSIGNED NULL,
  -- Se guarda el esquema copiado tal cual: si la empresa cambia de esquema,
  -- la historia sigue diciendo de dónde salió cada copia.
  esquema     VARCHAR(64)  NOT NULL,
  origen      ENUM('automatico', 'descarga') NOT NULL,
  -- Con milisegundos: una base pequeña se copia en menos de un segundo.
  inicio      DATETIME(3)  NOT NULL,
  fin         DATETIME(3)  NULL,
  estado      ENUM('ok', 'error') NOT NULL,
  -- Tamaño comprimido (.sql.gz).
  bytes       BIGINT UNSIGNED NULL,
  tablas      INT UNSIGNED NULL,
  filas       BIGINT UNSIGNED NULL,
  -- Nombre del archivo (sin ruta) en el respaldo automático; NULL en descargas.
  archivo     VARCHAR(255) NULL,
  error       VARCHAR(500) NULL,
  -- Quién pidió la descarga (`admin:<usuario>`) o `sistema:respaldo-nocturno`.
  actor       VARCHAR(190) NULL,
  KEY ix_respaldos_empresa (empresa_id, origen, inicio),
  KEY ix_respaldos_inicio (inicio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
