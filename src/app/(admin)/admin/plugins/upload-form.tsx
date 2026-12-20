"use client";

import { useActionState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { uploadPackage } from "./upload";

export function UploadForm() {
  const [result, action, pending] = useActionState(uploadPackage, null);
  return (
    <Card className="p-6">
      <form action={action} className="grid gap-4">
        <div>
          <label htmlFor="package" className="font-semibold">Plugin-Paket hochladen</label>
          <p id="package-info" className="mt-1 text-sm text-muted">ZIP mit manifest.json, Logo und bis zu fünf Screenshots · maximal 3 MB</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input required id="package" name="package" aria-describedby="package-info" type="file" accept=".zip,application/zip"
            disabled={pending} onChange={event => {
              const input = event.currentTarget;
              input.setCustomValidity((input.files?.[0]?.size ?? 0) > 3 * 1024 * 1024 ? "Die Datei darf maximal 3 MB groß sein." : "");
              input.reportValidity();
            }}
            className="h-11 min-w-0 flex-auto rounded-xl border border-border-strong px-3 text-sm file:mr-3 file:h-full file:cursor-pointer file:font-medium file:text-accent" />
          <Button type="submit" disabled={pending}><Upload />{pending ? "Paket wird geprüft …" : "Im Store veröffentlichen"}</Button>
        </div>
        {result?.error && <p role="alert" className="text-sm text-danger">{result.error}</p>}
        {result?.success && <p role="status" className="text-sm text-accent">{result.success}</p>}
      </form>
    </Card>
  );
}
