import { createServerFn } from "@tanstack/react-start";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import {
	addVariantInput,
	createActivityInput,
	createCategoryInput,
	deleteActivityInput,
	deleteCategoryInput,
	deleteVariantInput,
	renameActivityInput,
	renameCategoryInput,
	renameVariantInput,
} from "./catalogue-inputs";
import {
	addVariant,
	createActivity,
	createCategory,
	deleteActivity,
	deleteCategory,
	deleteVariant,
	readComposerCatalogue,
	renameActivity,
	renameCategory,
	renameVariant,
} from "./compose-catalogue.server";

/**
 * the composer's read: the unit's whole catalogue with the counts the screen shows before anything
 * is pressed. the two funnels are not in it — they are declarations in `./funnels.ts`.
 */
export const getComposedCatalogue = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.handler(() => readComposerCatalogue(getDb()));

/**
 * every write below is an endpoint reachable without the screen that draws it, so the seat is the
 * middleware's to say and the rule behind it refuses an agent a second time — `mayComposeCatalogue`,
 * asked inside the write itself, is the one a test can call.
 */
export const addCatalogueCategory = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(createCategoryInput)
	.handler(({ data, context }) =>
		createCategory(getDb(), { ...data, actor: context.seat.role }),
	);

export const renameCatalogueCategory = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(renameCategoryInput)
	.handler(({ data, context }) =>
		renameCategory(getDb(), { ...data, actor: context.seat.role }),
	);

/** the move and the delete are one write, so the activities are never homeless. */
export const deleteCatalogueCategory = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(deleteCategoryInput)
	.handler(({ data, context }) =>
		deleteCategory(getDb(), { ...data, actor: context.seat.role }),
	);

export const addCatalogueActivity = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(createActivityInput)
	.handler(({ data, context }) =>
		createActivity(getDb(), { ...data, actor: context.seat.role }),
	);

export const renameCatalogueActivity = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(renameActivityInput)
	.handler(({ data, context }) =>
		renameActivity(getDb(), { ...data, actor: context.seat.role }),
	);

/** the variants go with it in the same batch; the logged events are the record and they stay. */
export const deleteCatalogueActivity = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(deleteActivityInput)
	.handler(({ data, context }) =>
		deleteActivity(getDb(), { ...data, actor: context.seat.role }),
	);

export const addCatalogueVariant = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(addVariantInput)
	.handler(({ data, context }) =>
		addVariant(getDb(), { ...data, actor: context.seat.role }),
	);

export const renameCatalogueVariant = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(renameVariantInput)
	.handler(({ data, context }) =>
		renameVariant(getDb(), { ...data, actor: context.seat.role }),
	);

/** refused while the variant is logged or in a challenge */
export const deleteCatalogueVariant = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(deleteVariantInput)
	.handler(({ data, context }) =>
		deleteVariant(getDb(), { ...data, actor: context.seat.role }),
	);
