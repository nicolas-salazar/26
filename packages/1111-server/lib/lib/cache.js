export class TtlCache {
    store = new Map();
    ttlMs;
    constructor(ttlMs = 24 * 60 * 60 * 1000) {
        this.ttlMs = ttlMs;
    }
    get(key) {
        const entry = this.store.get(key);
        if (!entry)
            return null;
        if (Date.now() > entry.expiresAt) {
            this.store.delete(key);
            return null;
        }
        return entry.data;
    }
    set(key, data) {
        this.store.set(key, { data, expiresAt: Date.now() + this.ttlMs });
    }
    invalidate(key) {
        this.store.delete(key);
    }
    invalidateAll() {
        this.store.clear();
    }
}
//# sourceMappingURL=cache.js.map