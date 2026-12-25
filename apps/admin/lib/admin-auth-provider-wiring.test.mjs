import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const providerPath = fileURLToPath(
  new URL("../components/auth/admin-auth-provider.tsx", import.meta.url),
);
const providerSource = readFileSync(providerPath, "utf8");
const sourceFile = ts.createSourceFile(
  providerPath,
  providerSource,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

function findNodes(node, predicate, matches = []) {
  if (predicate(node)) matches.push(node);
  ts.forEachChild(node, (child) => {
    findNodes(child, predicate, matches);
  });
  return matches;
}

test("provider passes its captured session token to identity verification", () => {
  const verifyAdminAndSet = findNodes(
    sourceFile,
    (node) =>
      ts.isFunctionDeclaration(node) &&
      node.name?.text === "verifyAdminAndSet",
  )[0];

  assert.ok(verifyAdminAndSet, "verifyAdminAndSet must exist");
  assert.equal(verifyAdminAndSet.parameters[0]?.name.getText(sourceFile), "token");

  const identityCall = findNodes(
    verifyAdminAndSet,
    (node) =>
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "verifyAdminProviderIdentity",
  )[0];

  assert.ok(identityCall, "provider must call verifyAdminProviderIdentity");
  const options = identityCall.arguments[0];
  assert.ok(options && ts.isObjectLiteralExpression(options));

  const sessionToken = options.properties.find(
    (property) =>
      ts.isPropertyAssignment(property) &&
      property.name.getText(sourceFile) === "sessionToken",
  );
  assert.ok(sessionToken, "provider must pass sessionToken");
  assert.ok(ts.isIdentifier(sessionToken.initializer));
  assert.equal(sessionToken.initializer.text, "token");

  const sessionTokenCallers = findNodes(
    sourceFile,
    (node) =>
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "verifyAdminAndSet" &&
      node.arguments[0] &&
      ts.isPropertyAccessExpression(node.arguments[0]) &&
      node.arguments[0].expression.getText(sourceFile) === "session" &&
      node.arguments[0].name.text === "access_token",
  );
  assert.ok(
    sessionTokenCallers.length > 0,
    "verification must receive the access token from the Supabase session",
  );
});
