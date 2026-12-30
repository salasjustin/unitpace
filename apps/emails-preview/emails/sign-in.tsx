import { signIn } from "emails";

const { node } = signIn.template({
	unitName: "North Unit",
	senderName: "North Unit",
	code: "482913",
	link: "https://pru.example.com/sign-in/email?email=maria%40example.com&code=482913",
	expiresInMinutes: 15,
});

export default () => node;
