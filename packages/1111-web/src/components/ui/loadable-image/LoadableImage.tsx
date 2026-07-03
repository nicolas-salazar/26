import { type DetailedHTMLProps } from "react";
import { cn } from "@/lib/tailwind-utils";

export const LoadableImage = ({
	className,
	alt,
	...props
}: DetailedHTMLProps<React.ImgHTMLAttributes<HTMLImageElement>, HTMLImageElement>) => (
	<div className={cn("overflow-hidden bg-neutral-200", className)}>
		<img {...props} alt={alt ?? ""} className="h-full w-full object-cover" />
	</div>
);
