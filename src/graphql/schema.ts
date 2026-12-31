import SchemaBuilder from "@pothos/core";

const builder = new SchemaBuilder<object>({});

builder.queryType({
  fields: (field) => ({
    workspaceName: field.string({
      resolve: () => "Sales Order Workspace",
    }),
  }),
});

export const schema = builder.toSchema();
