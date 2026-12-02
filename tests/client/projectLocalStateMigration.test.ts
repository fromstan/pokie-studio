import {migratePersistedProjectBlueprintDraft} from "../../client/src/domain/blueprintDraftStorage.js";
import {migrateProfileTargetsStorage, profileTargetsStorageKey} from "../../client/src/domain/profileTargets.js";

type MemoryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem"> & {
    read: (key: string) => string | undefined;
};

function memoryStorage(initial: Record<string, string> = {}): MemoryStorage {
    const values = new Map(Object.entries(initial));
    return {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => {
            values.set(key, value);
        },
        removeItem: (key) => {
            values.delete(key);
        },
        read: (key) => values.get(key),
    };
}

function draftKey(root: string): string {
    return `pokie-studio:project-draft:v1:${root}`;
}

describe("project-local state migration", () => {
    it("moves the profile targets with the project path", () => {
        const storage = memoryStorage({[profileTargetsStorageKey("/old/slot")]: '{"rtpPct":96}'});
        migrateProfileTargetsStorage("/old/slot", "/new/slot", storage);

        expect(storage.read(profileTargetsStorageKey("/new/slot"))).toBe('{"rtpPct":96}');
        expect(storage.read(profileTargetsStorageKey("/old/slot"))).toBeUndefined();
    });

    it("does not overwrite targets already stored at the new path", () => {
        const storage = memoryStorage({
            [profileTargetsStorageKey("/old/slot")]: '{"rtpPct":96}',
            [profileTargetsStorageKey("/new/slot")]: '{"rtpPct":94}',
        });
        migrateProfileTargetsStorage("/old/slot", "/new/slot", storage);

        expect(storage.read(profileTargetsStorageKey("/new/slot"))).toBe('{"rtpPct":94}');
        expect(storage.read(profileTargetsStorageKey("/old/slot"))).toBeUndefined();
    });

    it("moves an unsaved saved-project draft with the project path", () => {
        const draft = '{"blueprint":{},"section":"basics","sourceHash":"sha256:old"}';
        const storage = memoryStorage({[draftKey("/old/slot")]: draft});
        migratePersistedProjectBlueprintDraft("/old/slot", "/new/slot", storage);

        expect(storage.read(draftKey("/new/slot"))).toBe(draft);
        expect(storage.read(draftKey("/old/slot"))).toBeUndefined();
    });

    it("keeps a destination draft that already exists", () => {
        const storage = memoryStorage({
            [draftKey("/old/slot")]: '{"blueprint":{"old":true},"section":"basics","sourceHash":"sha256:old"}',
            [draftKey("/new/slot")]: '{"blueprint":{"new":true},"section":"basics","sourceHash":"sha256:new"}',
        });
        migratePersistedProjectBlueprintDraft("/old/slot", "/new/slot", storage);

        expect(storage.read(draftKey("/new/slot"))).toContain('"new":true');
        expect(storage.read(draftKey("/old/slot"))).toBeUndefined();
    });

    it("does nothing for an unchanged path and survives blocked storage", () => {
        const storage = memoryStorage({[profileTargetsStorageKey("/same")]: '{"rtpPct":96}'});
        migrateProfileTargetsStorage("/same", "/same", storage);
        expect(storage.read(profileTargetsStorageKey("/same"))).toBe('{"rtpPct":96}');

        const blocked = {
            getItem: () => {
                throw new Error("blocked");
            },
            setItem: () => {
                throw new Error("blocked");
            },
            removeItem: () => {
                throw new Error("blocked");
            },
        };
        expect(() => migrateProfileTargetsStorage("/old", "/new", blocked)).not.toThrow();
        expect(() => migratePersistedProjectBlueprintDraft("/old", "/new", blocked)).not.toThrow();
    });
});
