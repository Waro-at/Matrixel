#include "MxNotesAndSyncEngine.hpp"
#include "../../core/MxCoreCrypto.hpp"
#include "../../core/MxCoreSyncEngine.hpp"
#include "../../core/MxSqlite3Api.hpp"

#include <QDateTime>

namespace mx {

namespace {

static int64_t nowMs() {
    return static_cast<int64_t>(QDateTime::currentMSecsSinceEpoch());
}

} // namespace

void MxNotesAndSyncEngine::addCategory(const QString& name, const QString& icon) {
    const QString clean = name.trimmed();
    if (clean.isEmpty() || !m_vault) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;

    const std::string cid = "cat-" + mx::core::MxCoreCrypto::randomUuidV4().substr(0, 12);
    const std::string ownerId = m_vault->localSelfUserId().toStdString();
    const int64_t ts = nowMs();

    auto st = db.prepare(
        "INSERT INTO board_categories(category_id, owner_user_id, name, icon, color, ai_visible, sort_order, "
        "created_by_user_id, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, '', 1, "
        "(SELECT COALESCE(MAX(sort_order), 0) + 1 FROM board_categories WHERE deleted_at_ms IS NULL), "
        "?5, ?6, ?6, NULL, 1);");
    st.bindText(1, cid);
    st.bindText(2, ownerId);
    st.bindText(3, clean.toStdString());
    st.bindText(4, icon.trimmed().isEmpty() ? "✨" : icon.trimmed().toStdString());
    st.bindText(5, ownerId);
    st.bindInt64(6, ts);
    if (st.stepDone()) {
        m_activeCatId = QString::fromStdString(cid);
        m_boardStatus = QStringLiteral("✅ Liste angelegt");
        notifyLocalSqlMutation();
    }
}

bool MxNotesAndSyncEngine::shareActiveCategoryWithUser(const QString& granteeUserId) {
    if (!m_vault || m_activeCatId.isEmpty() || granteeUserId.trimmed().isEmpty()) return false;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return false;
    const bool ok = mx::core::MxCoreSyncEngine::grantEntityAccess(
        db, m_vault->localSelfUserId().toStdString(), granteeUserId.trimmed().toStdString(),
        "board_category", m_activeCatId.toStdString(), "editor");
    if (ok) {
        m_boardStatus = QStringLiteral("🤝 Liste geteilt mit ") + granteeUserId.trimmed();
        notifyLocalSqlMutation();
    }
    return ok;
}

void MxNotesAndSyncEngine::toggleActiveCategoryAiLock() {
    if (!m_vault || m_activeCatId.isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto st = db.prepare(
        "UPDATE board_categories SET ai_visible = CASE WHEN ai_visible = 0 THEN 1 ELSE 0 END, "
        "updated_at_ms = ?2 WHERE category_id = ?1;");
    st.bindText(1, m_activeCatId.toStdString());
    st.bindInt64(2, nowMs());
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::addTodo(const QString& text, bool important, const QString& description) {
    const QString clean = text.trimmed();
    if (clean.isEmpty() || !m_vault || m_activeCatId.isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;

    const std::string tid = "todo-" + mx::core::MxCoreCrypto::randomUuidV4().substr(0, 12);
    const int64_t ts = nowMs();
    auto shift = db.prepare(
        "UPDATE todo_items SET sort_order = sort_order + 1 WHERE category_id = ?1 AND deleted_at_ms IS NULL;");
    shift.bindText(1, m_activeCatId.toStdString());
    shift.stepDone();

    auto st = db.prepare(
        "INSERT INTO todo_items(todo_id, category_id, title, description, done, important, ai_created, "
        "sort_order, due_at_ms, tags_json, author_user_id, author_label, completed_by_label, "
        "created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, 0, ?5, 0, 0, NULL, '[]', ?6, ?7, '', ?8, ?8, NULL, 1);");
    st.bindText(1, tid);
    st.bindText(2, m_activeCatId.toStdString());
    st.bindText(3, clean.toStdString());
    st.bindText(4, description.trimmed().toStdString());
    st.bindInt(5, important ? 1 : 0);
    st.bindText(6, std::string("user-admin"));
    st.bindText(7, std::string("Walter"));
    st.bindInt64(8, ts);
    if (st.stepDone()) {
        m_boardStatus = QStringLiteral("✅ Aufgabe gespeichert");
        notifyLocalSqlMutation();
    }
}

void MxNotesAndSyncEngine::toggleTodoDone(const QString& todoId) {
    if (!m_vault || todoId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    const std::string who = std::string("Walter");
    auto st = db.prepare(
        "UPDATE todo_items SET done = CASE WHEN done = 0 THEN 1 ELSE 0 END, "
        "completed_by_label = CASE WHEN done = 0 THEN ?2 ELSE '' END, "
        "updated_at_ms = ?3 WHERE todo_id = ?1;");
    st.bindText(1, todoId.trimmed().toStdString());
    st.bindText(2, who);
    st.bindInt64(3, nowMs());
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::toggleTodoImportant(const QString& todoId) {
    if (!m_vault || todoId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto st = db.prepare(
        "UPDATE todo_items SET important = CASE WHEN important = 0 THEN 1 ELSE 0 END, "
        "updated_at_ms = ?2 WHERE todo_id = ?1;");
    st.bindText(1, todoId.trimmed().toStdString());
    st.bindInt64(2, nowMs());
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::updateTodo(const QString& todoId, const QString& text, const QString& description) {
    const QString clean = text.trimmed();
    if (!m_vault || todoId.trimmed().isEmpty() || clean.isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto st = db.prepare(
        "UPDATE todo_items SET title = ?2, description = ?3, updated_at_ms = ?4 WHERE todo_id = ?1;");
    st.bindText(1, todoId.trimmed().toStdString());
    st.bindText(2, clean.toStdString());
    st.bindText(3, description.trimmed().toStdString());
    st.bindInt64(4, nowMs());
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::deleteTodo(const QString& todoId) {
    if (!m_vault || todoId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    const int64_t ts = nowMs();
    auto st = db.prepare(
        "UPDATE todo_items SET deleted_at_ms = ?2, updated_at_ms = ?2 WHERE todo_id = ?1;");
    st.bindText(1, todoId.trimmed().toStdString());
    st.bindInt64(2, ts);
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::clearDoneTodos() {
    if (!m_vault || m_activeCatId.isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    const int64_t ts = nowMs();
    auto st = db.prepare(
        "UPDATE todo_items SET deleted_at_ms = ?2, updated_at_ms = ?2 "
        "WHERE category_id = ?1 AND done = 1 AND deleted_at_ms IS NULL;");
    st.bindText(1, m_activeCatId.toStdString());
    st.bindInt64(2, ts);
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::addNote(const QString& title, const QString& content, const QString& color) {
    if (!m_vault || m_activeCatId.isEmpty()) return;
    if (title.trimmed().isEmpty() && content.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;

    const std::string nid = "note-" + mx::core::MxCoreCrypto::randomUuidV4().substr(0, 12);
    const int64_t ts = nowMs();
    auto st = db.prepare(
        "INSERT INTO pin_notes(note_id, category_id, title, content, color, pinned, important, ai_created, "
        "sort_order, tags_json, author_user_id, author_label, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, ?5, 0, 0, 0, 0, '[]', ?6, ?7, ?8, ?8, NULL, 1);");
    st.bindText(1, nid);
    st.bindText(2, m_activeCatId.toStdString());
    st.bindText(3, title.trimmed().toStdString());
    st.bindText(4, content.trimmed().toStdString());
    st.bindText(5, color.trimmed().isEmpty() ? "amber" : color.trimmed().toStdString());
    st.bindText(6, std::string("user-admin"));
    st.bindText(7, std::string("Walter"));
    st.bindInt64(8, ts);
    if (st.stepDone()) {
        m_boardStatus = QStringLiteral("✅ Pinwand-Notiz gespeichert");
        notifyLocalSqlMutation();
    }
}

void MxNotesAndSyncEngine::updateNote(const QString& noteId, const QString& title, const QString& content, const QString& color) {
    if (!m_vault || noteId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto st = db.prepare(
        "UPDATE pin_notes SET title = ?2, content = ?3, color = ?4, updated_at_ms = ?5 WHERE note_id = ?1;");
    st.bindText(1, noteId.trimmed().toStdString());
    st.bindText(2, title.trimmed().toStdString());
    st.bindText(3, content.trimmed().toStdString());
    st.bindText(4, color.trimmed().isEmpty() ? "amber" : color.trimmed().toStdString());
    st.bindInt64(5, nowMs());
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::toggleNotePinned(const QString& noteId) {
    if (!m_vault || noteId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto st = db.prepare(
        "UPDATE pin_notes SET pinned = CASE WHEN pinned = 0 THEN 1 ELSE 0 END, "
        "updated_at_ms = ?2 WHERE note_id = ?1;");
    st.bindText(1, noteId.trimmed().toStdString());
    st.bindInt64(2, nowMs());
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::setNoteColor(const QString& noteId, const QString& colorKey) {
    if (!m_vault || noteId.trimmed().isEmpty() || colorKey.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto st = db.prepare(
        "UPDATE pin_notes SET color = ?2, updated_at_ms = ?3 WHERE note_id = ?1;");
    st.bindText(1, noteId.trimmed().toStdString());
    st.bindText(2, colorKey.trimmed().toStdString());
    st.bindInt64(3, nowMs());
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::deleteNote(const QString& noteId) {
    if (!m_vault || noteId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    const int64_t ts = nowMs();
    auto st = db.prepare(
        "UPDATE pin_notes SET deleted_at_ms = ?2, updated_at_ms = ?2 WHERE note_id = ?1;");
    st.bindText(1, noteId.trimmed().toStdString());
    st.bindInt64(2, ts);
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::reorderNote(const QString& draggedNoteId, const QString& targetNoteId) {
    if (!m_vault || draggedNoteId.isEmpty() || targetNoteId.isEmpty() || draggedNoteId == targetNoteId) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto q = db.prepare( "SELECT sort_order FROM pin_notes WHERE note_id = ?1;");
    q.bindText(1, targetNoteId.toStdString());
    if (!q.stepRow()) return;
    const int targetOrd = q.colInt(0);
    auto u = db.prepare( "UPDATE pin_notes SET sort_order = ?2, updated_at_ms = ?3 WHERE note_id = ?1;");
    u.bindText(1, draggedNoteId.toStdString());
    u.bindInt(2, targetOrd);
    u.bindInt64(3, nowMs());
    if (u.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::moveNoteStep(const QString& noteId, int delta) {
    if (!m_vault || noteId.isEmpty() || delta == 0) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto u = db.prepare(
        "UPDATE pin_notes SET sort_order = MAX(0, sort_order + ?2), updated_at_ms = ?3 WHERE note_id = ?1;");
    u.bindText(1, noteId.toStdString());
    u.bindInt(2, delta);
    u.bindInt64(3, nowMs());
    if (u.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::moveTodoStep(const QString& todoId, int delta) {
    if (!m_vault || todoId.isEmpty() || delta == 0) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto u = db.prepare(
        "UPDATE todo_items SET sort_order = MAX(0, sort_order + ?2), updated_at_ms = ?3 WHERE todo_id = ?1;");
    u.bindText(1, todoId.toStdString());
    u.bindInt(2, delta);
    u.bindInt64(3, nowMs());
    if (u.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::convertTodoToNote(const QString& todoId) {
    if (!m_vault || todoId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto q = db.prepare( "SELECT category_id, title, description FROM todo_items WHERE todo_id = ?1 AND deleted_at_ms IS NULL;");
    q.bindText(1, todoId.trimmed().toStdString());
    if (!q.stepRow()) return;
    const std::string cid = q.colText(0);
    const std::string title = q.colText(1);
    const std::string desc = q.colText(2);
    const std::string nid = "note-" + mx::core::MxCoreCrypto::randomUuidV4().substr(0, 12);
    const int64_t ts = nowMs();

    auto ins = db.prepare(
        "INSERT INTO pin_notes(note_id, category_id, title, content, color, pinned, important, ai_created, "
        "sort_order, tags_json, author_user_id, author_label, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, 'amber', 0, 0, 0, 0, '[]', ?5, ?6, ?7, ?7, NULL, 1);");
    ins.bindText(1, nid);
    ins.bindText(2, cid);
    ins.bindText(3, title);
    ins.bindText(4, desc);
    ins.bindText(5, std::string("user-admin"));
    ins.bindText(6, std::string("Walter"));
    ins.bindInt64(7, ts);
    if (!ins.stepDone()) return;

    auto mvAtt = db.prepare(
        "UPDATE media_attachments SET owner_kind = 'note', owner_id = ?2, updated_at_ms = ?3 "
        "WHERE owner_kind = 'todo' AND owner_id = ?1 AND deleted_at_ms IS NULL;");
    mvAtt.bindText(1, todoId.trimmed().toStdString());
    mvAtt.bindText(2, nid);
    mvAtt.bindInt64(3, ts);
    mvAtt.stepDone();

    auto del = db.prepare( "UPDATE todo_items SET deleted_at_ms = ?2, updated_at_ms = ?2 WHERE todo_id = ?1;");
    del.bindText(1, todoId.trimmed().toStdString());
    del.bindInt64(2, ts);
    del.stepDone();
    notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::convertNoteToTodo(const QString& noteId) {
    if (!m_vault || noteId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    auto q = db.prepare( "SELECT category_id, title, content, important FROM pin_notes WHERE note_id = ?1 AND deleted_at_ms IS NULL;");
    q.bindText(1, noteId.trimmed().toStdString());
    if (!q.stepRow()) return;
    const std::string cid = q.colText(0);
    std::string title = q.colText(1);
    const std::string content = q.colText(2);
    const int imp = q.colInt(3);
    if (title.empty()) title = content.substr(0, 120);
    const std::string tid = "todo-" + mx::core::MxCoreCrypto::randomUuidV4().substr(0, 12);
    const int64_t ts = nowMs();

    auto ins = db.prepare(
        "INSERT INTO todo_items(todo_id, category_id, title, description, done, important, ai_created, "
        "sort_order, due_at_ms, tags_json, author_user_id, author_label, completed_by_label, "
        "created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, 0, ?5, 0, 0, NULL, '[]', ?6, ?7, '', ?8, ?8, NULL, 1);");
    ins.bindText(1, tid);
    ins.bindText(2, cid);
    ins.bindText(3, title);
    ins.bindText(4, content);
    ins.bindInt(5, imp);
    ins.bindText(6, std::string("user-admin"));
    ins.bindText(7, std::string("Walter"));
    ins.bindInt64(8, ts);
    if (!ins.stepDone()) return;

    auto mvAtt = db.prepare(
        "UPDATE media_attachments SET owner_kind = 'todo', owner_id = ?2, updated_at_ms = ?3 "
        "WHERE owner_kind = 'note' AND owner_id = ?1 AND deleted_at_ms IS NULL;");
    mvAtt.bindText(1, noteId.trimmed().toStdString());
    mvAtt.bindText(2, tid);
    mvAtt.bindInt64(3, ts);
    mvAtt.stepDone();

    auto del = db.prepare( "UPDATE pin_notes SET deleted_at_ms = ?2, updated_at_ms = ?2 WHERE note_id = ?1;");
    del.bindText(1, noteId.trimmed().toStdString());
    del.bindInt64(2, ts);
    del.stepDone();
    notifyLocalSqlMutation();
}

} // namespace mx
