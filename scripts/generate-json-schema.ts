// Writes form-config.schema.json so editors can autocomplete and check JSON configs.
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { formConfigShapeSchema } from "../src/schema";

const jsonSchema = z.toJSONSchema(formConfigShapeSchema, { target: "draft-2020-12", io: "input" });
writeFileSync(
  new URL("../form-config.schema.json", import.meta.url),
  JSON.stringify({ ...jsonSchema, title: "react-all-in-one-form form config" }, null, 2) + "\n",
);
console.log("Wrote form-config.schema.json");
