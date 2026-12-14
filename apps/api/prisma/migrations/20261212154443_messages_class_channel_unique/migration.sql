-- One class channel per course; private chats already have a unique pair key.
CREATE UNIQUE INDEX "conversations_class_course_key"
  ON "conversations" ("course_id")
  WHERE "kind" = 'CLASS';
