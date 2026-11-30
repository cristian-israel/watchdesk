-- Suporte a resposta/citação de mensagens no chat (prints continuam efêmeros, sem gravar no banco).

ALTER TABLE chat_messages
  ADD COLUMN reply_to_id BIGINT NULL,
  ADD COLUMN reply_author VARCHAR(80) NULL,
  ADD COLUMN reply_body VARCHAR(200) NULL,
  ADD COLUMN reply_has_image TINYINT(1) NOT NULL DEFAULT 0;

