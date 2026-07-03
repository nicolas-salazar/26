import { format, formatDistanceToNowStrict } from "date-fns";
import { es } from "date-fns/locale/es";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Comment, Entry, EntryDetail } from "@1111/shared";
import { Button } from "@/components/ui/button";
import { LoadableImage } from "@/components/ui/loadable-image";
import { ImageZoom } from "@/components/ui/shadcn-io/image-zoom";
import { useAddComment } from "@/hooks/useAddComment";
import { useUser } from "@/hooks/useUser";
import { cn } from "@/lib/tailwind-utils";

export const EntryCard = ({ entry }: { entry: EntryDetail }) => {
	const { comments, content, date, media, n, title, previousEntry, nextEntry, createdBy } = entry;
	const { data: author } = useUser(createdBy);

	const authorName = author?.alias ?? author?.displayName ?? "…";	

	return (
		<div className="flex min-h-fit w-full flex-col overflow-hidden rounded-xl border bg-background text-card-foreground shadow">
			<Header previousEntry={previousEntry} nextEntry={nextEntry} />

			{media.length > 0 && <MediaCarousel media={media} />}

			{/* Content */}
			<div className="flex flex-col gap-4 px-4 py-5">
				{/* Date headline + divider */}
				<div className="flex flex-col gap-2">
					<p className="font-bold text-primary text-xs uppercase tracking-widest">
						{format(date, "EEEE, d 'de' MMMM 'de' yyyy", { locale: es })}
					</p>
					<p className="text-muted-foreground text-xs">por <b>{authorName}</b></p>
					<div className="h-px bg-border" />
				</div>

				{/* Title + #N */}
				<div className="flex items-center justify-between gap-3">
					<h2 className="font-bold text-3xl leading-tight tracking-tight">{title}</h2>
					<span className="shrink-0 font-bold text-muted-foreground text-3xl">#{n}</span>
				</div>

				{/* Body */}
				<p className="hyphens-auto whitespace-pre-wrap text-left text-muted-foreground leading-relaxed">
					{content.join("\n\n")}
				</p>
			</div>

			{/* Timeline notes */}
			<div className="border-t">
				<TimelineNotes comments={comments} entryId={entry.id} />
			</div>
		</div>
	);
};

const MediaCarousel = ({ media }: { media: EntryDetail["media"] }) => {
	const [activeIndex, setActiveIndex] = useState(0);
	const isMultiple = media.length > 1;

	const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
		const el = e.currentTarget;
		const itemWidth = el.clientWidth * 0.85 + 8;
		setActiveIndex(Math.round(el.scrollLeft / itemWidth));
	};

	return (
		<div>
			<div
				className={cn(
					"flex snap-x snap-mandatory overflow-x-auto",
					isMultiple ? "gap-2 px-2 pt-2" : "",
				)}
				onScroll={isMultiple ? handleScroll : undefined}
			>
				{media.map((item, i) => (
					<div
						className={cn(
							"shrink-0 snap-start overflow-hidden",
							isMultiple
								? cn("h-64 w-[85%]", i > 0 && "rounded-xl")
								: "h-72 w-full",
						)}
						key={item.src}
					>
						{item.type === "image" ? (
							<ImageZoom backdropClassName='[&_[data-rmiz-modal-overlay="visible"]]:bg-black/80'>
								<LoadableImage className="h-full w-full object-cover" src={item.src} />
							</ImageZoom>
						) : (
							<div className="relative h-full">
								<video
									autoPlay
									className="h-full w-full object-cover"
									controls
									muted
									src={item.src}
								>
									<track default kind="captions" label="Español" src="" srcLang="es" />
								</video>
								{/* biome-ignore lint/a11y/useAnchorContent: Will skip it for now */}
								<a
									className="video-anchor absolute top-0 left-0 h-full w-full"
									href={item.src}
									rel="noreferrer"
									target="_blank"
								/>
							</div>
						)}
					</div>
				))}
			</div>

			{isMultiple && (
				<div className="flex justify-center gap-1.5 py-2">
					{media.map((_, i) => (
						<div
							// biome-ignore lint/suspicious/noArrayIndexKey: index is stable for media items
							key={i}
							className={cn(
								"h-1.5 rounded-full transition-all duration-200",
								i === activeIndex ? "w-4 bg-primary" : "w-1.5 bg-border",
							)}
						/>
					))}
				</div>
			)}
		</div>
	);
};

const Header = ({
	previousEntry,
	nextEntry,
}: {
	previousEntry: Entry | null;
	nextEntry: Entry | null;
}) => (
	<div className="flex items-center justify-between rounded-t-xl border-b bg-card px-4 py-2">
		<Button className="flex items-center gap-3 px-0" size="sm" variant="ghost">
			<Link className="flex gap-2" to="/home">
				<div className="size-3 rounded-full bg-red-500"></div>
				<div className="size-3 rounded-full bg-yellow-500"></div>
				<div className="size-3 rounded-full bg-green-500"></div>
			</Link>
		</Button>

		<div className="flex items-center gap-2">
			{previousEntry && (
				<Link to={`/entry/${previousEntry.id}`}>
					<Button className="text-xs" size="sm" variant="outline">
						Anterior
					</Button>
				</Link>
			)}
			{nextEntry && (
				<Link to={`/entry/${nextEntry.id}`}>
					<Button className="text-xs" size="sm" variant="outline">
						Siguiente
					</Button>
				</Link>
			)}
		</div>
	</div>
);

const TimelineNotes = ({
	comments,
	entryId,
}: {
	comments: Comment[];
	entryId: string;
}) => {
	const [text, setText] = useState("");
	const { mutate, isPending } = useAddComment(entryId);

	const submit = () => {
		if (!text.trim()) return;
		mutate(text.trim(), { onSuccess: () => setText("") });
	};

	return (
		<div className="flex flex-col px-4 py-4">
			{comments.length === 0 && (
				<p className="pb-4 text-muted-foreground text-sm">Aún no hay notas.</p>
			)}

			<div className="flex flex-col">
				{comments.map((comment, i) => (
					<TimelineItem
						comment={comment}
						isLast={i === comments.length - 1}
						key={comment.id}
						showTimeline={comments.length > 1}
					/>
				))}
			</div>

			<div className="flex items-center gap-2 pt-2">
				<input
					className="flex-1 rounded-full border bg-background px-4 py-2 text-sm outline-none"
					onChange={(e) => setText(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") submit();
					}}
					placeholder="Escribe algo..."
					value={text}
				/>
				<button
					className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
					disabled={!text.trim() || isPending}
					onClick={submit}
					type="button"
				>
					↑
				</button>
			</div>
		</div>
	);
};

const TimelineItem = ({
	comment,
	isLast,
	showTimeline,
}: {
	comment: Comment;
	isLast: boolean;
	showTimeline: boolean;
}) => {
	const { data: user } = useUser(comment.userId);
	const displayName = user?.alias ?? user?.displayName ?? "…";
	const initial = displayName.charAt(0).toUpperCase();

	const avatar = (
		<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-neutral-200 font-bold text-neutral-500 text-xs">
			{initial}
		</span>
	);

	const meta = (
		<div className="flex items-center gap-1.5 text-xs">
			<span className="font-semibold text-foreground">{displayName}</span>
			<span className="text-muted-foreground">·</span>
			<span className="text-muted-foreground">
				{format(comment.createdAt, "d MMM, HH:mm", { locale: es })}
			</span>
		</div>
	);

	if (showTimeline) {
		return (
			<div className="flex gap-3">
				<div className="flex flex-col items-center">
					{avatar}
					{!isLast && <div className="mt-1 w-px flex-1 bg-border" />}
				</div>
				<div className={cn("flex flex-col gap-1", isLast ? "pb-2" : "pb-5")}>
					{meta}
					<p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{comment.text}</p>
				</div>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-1.5 pb-2">
			<div className="flex items-center gap-2">{avatar}{meta}</div>
			<p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{comment.text}</p>
		</div>
	);
};
