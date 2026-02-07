/**
 * sessions.js — In-memory session store for conversation history.
 *
 * Each session tracks:
 *   - Unique session ID
 *   - Chat history (last N exchanges)
 *   - Created/updated timestamps
 *
 * Sessions auto-expire after 1 hour of inactivity.
 */

import { v4 as uuidv4 } from "uuid";

const MAX_HISTORY = 20; // Max exchanges per session
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour

class SessionManager {
  constructor() {
    this.sessions = new Map();

    // Cleanup expired sessions every 10 minutes
    setInterval(() => this._cleanup(), 10 * 60 * 1000);
  }

  /**
   * Create a new session.
   * @returns {string} Session ID
   */
  create() {
    const id = uuidv4();
    this.sessions.set(id, {
      id,
      history: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return id;
  }

  /**
   * Get a session, creating one if it doesn't exist.
   */
  get(sessionId) {
    if (!sessionId || !this.sessions.has(sessionId)) {
      const id = sessionId || this.create();
      if (!this.sessions.has(id)) {
        this.sessions.set(id, {
          id,
          history: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
      return this.sessions.get(id);
    }
    return this.sessions.get(sessionId);
  }

  /**
   * Add an exchange to session history.
   */
  addExchange(sessionId, human, ai) {
    const session = this.get(sessionId);
    session.history.push({ human, ai });

    // Trim to max history
    if (session.history.length > MAX_HISTORY) {
      session.history = session.history.slice(-MAX_HISTORY);
    }

    session.updatedAt = Date.now();
  }

  /**
   * Get chat history for a session.
   */
  getHistory(sessionId) {
    const session = this.get(sessionId);
    return session.history;
  }

  /**
   * Clear a session's history.
   */
  clear(sessionId) {
    const session = this.get(sessionId);
    session.history = [];
    session.updatedAt = Date.now();
  }

  /**
   * Delete expired sessions.
   */
  _cleanup() {
    const now = Date.now();
    let removed = 0;
    for (const [id, session] of this.sessions) {
      if (now - session.updatedAt > SESSION_TTL_MS) {
        this.sessions.delete(id);
        removed++;
      }
    }
    if (removed > 0) {
      console.log(`🧹 Cleaned up ${removed} expired session(s)`);
    }
  }

  /**
   * Get active session count.
   */
  get count() {
    return this.sessions.size;
  }
}

const sessionManager = new SessionManager();
export default sessionManager;
