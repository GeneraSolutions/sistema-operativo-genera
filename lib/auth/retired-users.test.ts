import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  isRetiredUser,
  releaseRetiredUsername,
  withoutRetiredUsers,
} from "./retired-users";

const oldId = "11111111-1111-1111-1111-111111111111";
const newId = "22222222-2222-2222-2222-222222222222";
const retired = [oldId, "tatiana"];

assert.equal(isRetiredUser({ id: oldId, username: "tatiana" }, retired), true);
assert.equal(isRetiredUser({ id: newId, username: "tatiana" }, retired), false);
assert.equal(isRetiredUser({ username: "tatiana" }, retired), true);
assert.equal(isRetiredUser({ id: newId, username: "Tatiana" }, retired), false);

const visible = withoutRetiredUsers(
  [
    { id: oldId, username: "tatiana", name: "vieja" },
    { id: newId, username: "tatiana", name: "nueva" },
    { id: "otro", username: "camilo", name: "Camilo" },
  ],
  retired
);
assert.deepEqual(
  visible.map((user) => user.id),
  [newId, "otro"]
);

const released = releaseRetiredUsername(retired, "Tatiana");
assert.deepEqual(released, [oldId]);
assert.equal(isRetiredUser({ id: oldId, username: "tatiana" }, released), true);
assert.equal(isRetiredUser({ username: "tatiana" }, released), false);

async function exerciseStore() {
  const dir = mkdtempSync(path.join(tmpdir(), "genera-users-"));
  const previous = process.cwd();
  process.chdir(dir);
  try {
    const { createUser, deleteUser, listUsers, syncDirectoryUsers, upsertDirectoryFromSession } =
      await import("./store");

    const created = await createUser({
      username: "Tatiana",
      name: "Tatiana",
      role: "comercial",
      password: "clave1234",
    });
    assert.equal(created.username, "tatiana");
    assert.ok((await listUsers()).some((user) => user.username === "tatiana"));

    await deleteUser(created.id);
    assert.equal(
      (await listUsers()).some((user) => user.username === "tatiana"),
      false
    );

    const again = await createUser({
      username: "tatiana",
      name: "Tatiana Gómez",
      role: "ingenieria",
      password: "otraclave1",
    });
    assert.notEqual(again.id, created.id);
    assert.equal(again.name, "Tatiana Gómez");
    assert.equal(again.active, true);
    const listed = await listUsers();
    assert.equal(listed.filter((user) => user.username === "tatiana").length, 1);

    await assert.rejects(
      () =>
        createUser({
          username: "tatiana",
          name: "Otra",
          role: "comercial",
          password: "clave1234",
        }),
      /ya existe/
    );

    const revived = await syncDirectoryUsers([
      {
        id: created.id,
        username: "tatiana",
        name: "Tatiana vieja",
        role: "comercial",
        active: true,
        createdAt: created.createdAt,
      },
    ]);
    assert.equal(
      revived.some((user) => user.id === created.id),
      false
    );
    assert.equal(
      revived.find((user) => user.username === "tatiana")?.name,
      "Tatiana Gómez"
    );

    await upsertDirectoryFromSession({
      id: created.id,
      username: "tatiana",
      name: "Sesión vieja",
      role: "comercial",
    });
    const afterSession = await listUsers();
    assert.equal(
      afterSession.find((user) => user.username === "tatiana")?.name,
      "Tatiana Gómez"
    );

    const alguien = await createUser({
      username: "andres",
      name: "Andrés",
      role: "operaciones",
      password: "clave1234",
    });
    assert.ok((await listUsers()).some((user) => user.id === alguien.id));
  } finally {
    process.chdir(previous);
    rmSync(dir, { recursive: true, force: true });
  }
}

exerciseStore().then(
  () => {
    console.log("retired users ok");
  },
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
