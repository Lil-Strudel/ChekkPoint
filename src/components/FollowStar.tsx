import { cn } from "~/lib/utils";

export default function FollowStar(props: {
	bib: string;
	followed: boolean;
	onToggle: () => void;
	class?: string;
}) {
	return (
		<button
			type="button"
			aria-pressed={props.followed}
			aria-label={`${props.followed ? "Unfollow" : "Follow"} bib ${props.bib}`}
			title={props.followed ? "Unfollow" : "Follow"}
			onClick={(event) => {
				event.stopPropagation();
				props.onToggle();
			}}
			class={cn(
				"cursor-pointer rounded-sm text-base leading-none focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring/40",
				props.followed
					? "text-forest font-bold"
					: "text-muted-foreground/60 hover:text-foreground",
				props.class,
			)}
		>
			{props.followed ? "★" : "☆"}
		</button>
	);
}
