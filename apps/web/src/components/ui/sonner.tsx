import {
	CircleCheckIcon,
	InfoIcon,
	Loader2Icon,
	OctagonXIcon,
	TriangleAlertIcon,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

// the registry's copy reads a theme off next-themes and hands it to Sonner. no dark set is authored
// here and no .dark class is ever applied, so the theme is the app's own and the package is not a
// dependency. its `toaster group` class and `cn-toast` classNames go with it: no stylesheet this
// app loads draws any of the three, and a name nothing draws paints nothing
const Toaster = ({ ...props }: ToasterProps) => {
	return (
		<Sonner
			icons={{
				success: <CircleCheckIcon className="size-4" />,
				info: <InfoIcon className="size-4" />,
				warning: <TriangleAlertIcon className="size-4" />,
				error: <OctagonXIcon className="size-4" />,
				loading: <Loader2Icon className="size-4 animate-spin" />,
			}}
			style={
				{
					"--normal-bg": "var(--popover)",
					"--normal-text": "var(--popover-foreground)",
					"--normal-border": "var(--border)",
					// the registry writes var(--radius); this token file has no such name, and the card
					// and dialog it sits beside are both drawn at --radius-md
					"--border-radius": "var(--radius-md)",
				} as React.CSSProperties
			}
			{...props}
		/>
	);
};

export { Toaster };
