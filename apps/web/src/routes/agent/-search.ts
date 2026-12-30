import { myClientsInput } from "@/clients/clients-inputs";

// the um's and the agent's production screens read one period off the url
export { productionSearch } from "../_um/-search";

/** the Clients tab's challenge filter; anything that is no challenge id opens on the whole list */
export const clientsSearch = myClientsInput.extend({
	challenge: myClientsInput.shape.challenge.catch(undefined),
});
