import {isAbortedRequestMessage} from "../../client/src/domain/errorMessage.js";

describe("aborted request messages", () => {
    it("recognizes the server's cancelled-operation response", () => {
        expect(isAbortedRequestMessage("This operation was aborted")).toBe(true);
        expect(isAbortedRequestMessage("The operation was aborted.")).toBe(true);
        expect(isAbortedRequestMessage("signal is aborted without reason")).toBe(true);
    });

    it("keeps ordinary failures classified as real errors", () => {
        expect(isAbortedRequestMessage("Failed to fetch")).toBe(false);
        expect(isAbortedRequestMessage("Cannot prepare a runnable runtime")).toBe(false);
        expect(isAbortedRequestMessage("")).toBe(false);
    });
});
