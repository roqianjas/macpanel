import { describe, expect, it } from "vitest";
import { engineLabels } from "./Databases";

describe("label mesin database dari server", () => {
  it("memakai nama, versi, dan port dari layanan; versi tidak tertulis tetap", () => {
    const l = engineLabels([
      { id: "postgresql", label: "PostgreSQL 18", port: 5432 },
      { id: "mariadb", label: "MariaDB 12.3", port: 3306 },
      { id: "mysql", label: "MySQL 9.7", port: 3307 },
    ]);
    expect(l.pgsql).toBe("PostgreSQL 18 (port 5432)");
    expect(l.mariadb).toBe("MariaDB 12.3 (port 3306)");
    expect(l.mysql).toBe("MySQL 9.7 (port 3307)");
  });
  it("cadangan tanpa versi bila layanan belum termuat", () => {
    expect(engineLabels(undefined).pgsql).toBe("PostgreSQL (port 5432)");
    expect(engineLabels([]).mysql).toBe("MySQL (port 3307)");
  });
});
