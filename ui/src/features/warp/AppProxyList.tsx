import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { ListSearch, Pager, useListView } from "../list/ListTools";
import type { AppProxy } from "./model";

/** 5 baris per halaman: kartu tetap pendek walau ada puluhan proyek Compose. */
export const APP_PROXY_PAGE = 5;

/** Daftar aplikasi Docker yang terdeteksi di mesin (katalog terpasang + proyek Compose berjalan), dengan cari dan halaman.
 *  `docker === false` berarti Docker mati, jadi tidak ada yang bisa dideteksi: katakan itu, jangan tampilkan daftar kosong tanpa sebab. */
export default function AppProxyList({ apps, docker, row }: { apps: readonly AppProxy[]; docker?: boolean; row: (a: AppProxy) => ReactNode }) {
  const t = useT();
  const lv = useListView(apps, (a) => `${a.name} ${a.id} ${(a.services ?? []).join(" ")}`, APP_PROXY_PAGE);
  if (apps.length === 0) return <p className="muted">{t(docker === false ? "warp.apps.dockerOff" : "warp.apps.empty")}</p>;
  return (
    <>
      <ListSearch lv={lv} label={t("warp.apps.search")} minItems={APP_PROXY_PAGE + 1} />
      {lv.filteredCount === 0 ? <p className="muted">{t("warp.apps.noMatch")}</p> : <ul className="list">{lv.view.rows.map(row)}</ul>}
      <Pager lv={lv} />
    </>
  );
}
