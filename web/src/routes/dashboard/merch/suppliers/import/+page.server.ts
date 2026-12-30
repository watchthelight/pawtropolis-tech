// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { importFile } from "$lib/server/merch/catalog";
import { COLUMNS, readRows, type ColumnMap } from "$lib/server/merch/csv";
import { attempt, flag, text } from "$lib/server/merch/form";
import { dropUpload, getUpload, keepUpload } from "$lib/server/merch/uploads";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
  requireMerch(locals);
  return { columns: COLUMNS.map(({ key, label, required }) => ({ key, label, required })) };
};

/** Runs the import and takes it back. What the page shows is what will happen. */
function preview(fileId: string, fullList: boolean, actor: string) {
  const upload = getUpload(fileId);
  const missing = COLUMNS.filter((column) => column.required && !(column.key in upload.map)).map(
    (column) => column.label
  );
  const content = missing.length > 0 ? null : readRows(upload.table, upload.map);
  const result =
    content &&
    importFile(content, {
      fileName: upload.fileName,
      bytes: upload.bytes,
      fullList,
      dryRun: true,
      actor,
    });
  return {
    fileId,
    fileName: upload.fileName,
    fullList,
    header: upload.table.header,
    map: upload.map,
    missing,
    sample: upload.table.rows.slice(0, 3).map((row) => row.cells),
    result: result && {
      ...result,
      errors: result.errors.slice(0, 50),
      errorCount: result.errors.length,
      suppliers: result.suppliers.map((supplier) => ({
        ...supplier,
        lineCount: supplier.lines.length,
        lines: supplier.lines.slice(0, 40),
      })),
    },
  };
}

export const actions: Actions = {
  check: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(async () => {
      const { id } = await keepUpload(form.get("file"));
      return { preview: preview(id, false, actor), message: "" };
    });
  },
  map: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      const fileId = text(form, "file");
      const upload = getUpload(fileId);
      const map: ColumnMap = {};
      for (const column of COLUMNS) {
        const at = text(form, `map.${column.key}`);
        if (at !== "" && upload.table.header[Number(at)] !== undefined)
          map[column.key] = Number(at);
      }
      upload.map = map;
      return { preview: preview(fileId, flag(form, "fullList"), actor), message: "" };
    });
  },
  import: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      const fileId = text(form, "file");
      const upload = getUpload(fileId);
      const done = importFile(readRows(upload.table, upload.map), {
        fileName: upload.fileName,
        bytes: upload.bytes,
        fullList: flag(form, "fullList"),
        dryRun: false,
        actor,
      });
      dropUpload(fileId);
      return {
        done: {
          suppliers: done.suppliers.map(({ lines, ...supplier }) => ({
            ...supplier,
            changes: lines.length,
          })),
          errors: done.errors.length,
        },
        message: "The file is imported",
      };
    });
  },
};
