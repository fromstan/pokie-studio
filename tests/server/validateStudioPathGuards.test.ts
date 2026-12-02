import {validateLoadBlueprintRequest} from "../../server/blueprint/validateLoadBlueprintRequest.js";
import {validateSaveBlueprintRequest} from "../../server/blueprint/validateSaveBlueprintRequest.js";
import {validateCheckBlueprintSourceRequest} from "../../server/blueprint/validateCheckBlueprintSourceRequest.js";
import {validateParSheetImportRequest} from "../../server/blueprint/validateParSheetImportRequest.js";
import {validateParSheetExportRequest} from "../../server/blueprint/validateParSheetExportRequest.js";
import {validateBlueprintBuildRequest} from "../../server/blueprint/validateBlueprintBuildRequest.js";
import {validateSaveManagedBlueprintRequest} from "../../server/blueprint/validateSaveManagedBlueprintRequest.js";
import {validateBuildRequest} from "../../server/build/validateBuildRequest.js";
import {validateOpenFolderRequest} from "../../server/home/validateOpenFolderRequest.js";
import {validateNativeBrowseRequest} from "../../server/home/validateNativeBrowseRequest.js";
import {validateOutcomeLibrarySelector} from "../../server/outcomeLibrary/validateOutcomeLibrarySelector.js";
import {validateOutcomeLibraryGenerateRequest} from "../../server/outcomeLibrary/validateOutcomeLibraryGenerateRequest.js";
import {validateCertificationBuildRequest} from "../../server/certification/validateCertificationBuildRequest.js";
import {validateCertificationSourceValidateRequest} from "../../server/certification/validateCertificationSourceValidateRequest.js";
import {validateFairnessConfigureRequest} from "../../server/fairness/validateFairnessConfigureRequest.js";
import {validateFairnessVerifyRequest} from "../../server/fairness/validateFairnessVerifyRequest.js";
import {MAX_STUDIO_PATH_LENGTH} from "../../server/validateStudioPathLength.js";

const long = `/${"x".repeat(MAX_STUDIO_PATH_LENGTH)}`;

describe("Studio path guards at every filesystem-facing request boundary", () => {
    it.each([
        ["load blueprint", () => validateLoadBlueprintRequest({path: long})],
        ["save blueprint", () => validateSaveBlueprintRequest({path: `${long}.json`, blueprint: {}})],
        ["check blueprint source", () => validateCheckBlueprintSourceRequest({path: long, blueprintHash: "hash"})],
        ["PAR import", () => validateParSheetImportRequest({path: long})],
        ["PAR export", () => validateParSheetExportRequest({blueprint: {}, path: `${long}.xlsx`})],
        ["blueprint build preview", () => validateBlueprintBuildRequest({blueprint: {}, outDir: long})],
        ["managed save source", () => validateSaveManagedBlueprintRequest({blueprint: {}, sourceWorkbookPath: long})],
        ["project build", () => validateBuildRequest({target: "tsPackage", outDir: long})],
        ["open folder", () => validateOpenFolderRequest({path: long})],
        ["native browse", () => validateNativeBrowseRequest({kind: "directory", startPath: long})],
        ["outcome selector", () => validateOutcomeLibrarySelector({kind: "folder", libraryDir: long, modeName: "base"}, "selector")],
        ["outcome generation", () => validateOutcomeLibraryGenerateRequest({outDir: long})],
        ["certification build", () => validateCertificationBuildRequest({libraryDir: ".", outDir: long, modes: [{modeName: "base", seed: "s", sampleCount: 1}]})],
        ["certification pack model", () => validateCertificationBuildRequest({libraryDir: ".", outDir: "/tmp/out", modes: [{modeName: "base", seed: "s", sampleCount: 1}], pack: {modelSource: long}})],
        ["certification output template", () => validateCertificationBuildRequest({libraryDir: ".", outDir: "/tmp/out", modes: [{modeName: "base", seed: "s", sampleCount: 1}], output: {templateFile: long}})],
        ["certification source", () => validateCertificationSourceValidateRequest({libraryDir: long})],
        ["fairness configure", () => validateFairnessConfigureRequest({libraryDir: long, modeName: "base", serverSeed: "s", clientSeed: "c", nonce: 1})],
        ["fairness verify", () => validateFairnessVerifyRequest({proof: {}, sourceLibraryDir: long})],
    ])("rejects an oversized %s path", (_label, attempt) => {
        expect(attempt).toThrow(/at most 4096 characters/);
    });
});
