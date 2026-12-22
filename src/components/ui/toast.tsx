import type { PolymorphicProps } from "@kobalte/core/polymorphic";
import * as ToastPrimitive from "@kobalte/core/toast";
import type { VariantProps } from "class-variance-authority";
import { cva } from "class-variance-authority";
import type { JSX, ValidComponent } from "solid-js";
import { Show, splitProps } from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

export const toastVariants = cva(
	"group pointer-events-auto relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-xl border bg-popover py-3 pr-10 pl-4 shadow-glass transition-[transform,opacity] data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-(--kb-toast-swipe-end-x) data-[swipe=move]:translate-x-(--kb-toast-swipe-move-x) data-[swipe=move]:transition-none data-[opened]:animate-in data-[closed]:animate-out data-[swipe=end]:animate-out data-[closed]:fade-out-80 data-[opened]:fade-in-0",
	{
		variants: {
			variant: {
				default: "border-border text-popover-foreground",
				success: "border-forest/40 text-success-foreground",
				warning: "border-clay/50 text-warning-foreground",
				error: "border-destructive/50 text-error-foreground",
			},
		},
		defaultVariants: {
			variant: "default",
		},
	},
);
type ToastVariant = NonNullable<VariantProps<typeof toastVariants>["variant"]>;

type ToastListProps<T extends ValidComponent = "ol"> =
	ToastPrimitive.ToastListProps<T> & {
		class?: string | undefined;
	};

export const Toaster = <T extends ValidComponent = "ol">(
	props: PolymorphicProps<T, ToastListProps<T>>,
) => {
	const [local, others] = splitProps(props as ToastListProps, ["class"]);
	return (
		<Portal>
			<ToastPrimitive.Region>
				<ToastPrimitive.List
					class={cn(
						"fixed inset-x-0 bottom-0 z-60 flex max-h-screen flex-col gap-2 p-4 md:right-0 md:left-auto md:w-full md:max-w-md",
						local.class,
					)}
					{...others}
				/>
			</ToastPrimitive.Region>
		</Portal>
	);
};

type ToastRootProps<T extends ValidComponent = "li"> =
	ToastPrimitive.ToastRootProps<T> &
		VariantProps<typeof toastVariants> & { class?: string | undefined };

export const Toast = <T extends ValidComponent = "li">(
	props: PolymorphicProps<T, ToastRootProps<T>>,
) => {
	const [local, others] = splitProps(props as ToastRootProps, [
		"class",
		"variant",
	]);
	return (
		<ToastPrimitive.Root
			class={cn(toastVariants({ variant: local.variant }), local.class)}
			{...others}
		/>
	);
};

type ToastCloseButtonProps<T extends ValidComponent = "button"> =
	ToastPrimitive.ToastCloseButtonProps<T> & { class?: string | undefined };

export const ToastClose = <T extends ValidComponent = "button">(
	props: PolymorphicProps<T, ToastCloseButtonProps<T>>,
) => {
	const [local, others] = splitProps(props as ToastCloseButtonProps, ["class"]);
	return (
		<ToastPrimitive.CloseButton
			aria-label="Dismiss"
			class={cn(
				"absolute top-2 right-2 cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring/40",
				local.class,
			)}
			{...others}
		>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="size-4"
				aria-hidden="true"
			>
				<path d="M18 6l-12 12" />
				<path d="M6 6l12 12" />
			</svg>
		</ToastPrimitive.CloseButton>
	);
};

type ToastTitleProps<T extends ValidComponent = "div"> =
	ToastPrimitive.ToastTitleProps<T> & {
		class?: string | undefined;
	};

export const ToastTitle = <T extends ValidComponent = "div">(
	props: PolymorphicProps<T, ToastTitleProps<T>>,
) => {
	const [local, others] = splitProps(props as ToastTitleProps, ["class"]);
	return (
		<ToastPrimitive.Title
			class={cn("text-sm font-semibold", local.class)}
			{...others}
		/>
	);
};

type ToastDescriptionProps<T extends ValidComponent = "div"> =
	ToastPrimitive.ToastDescriptionProps<T> & { class?: string | undefined };

export const ToastDescription = <T extends ValidComponent = "div">(
	props: PolymorphicProps<T, ToastDescriptionProps<T>>,
) => {
	const [local, others] = splitProps(props as ToastDescriptionProps, ["class"]);
	return (
		<ToastPrimitive.Description
			class={cn("text-sm text-muted-foreground", local.class)}
			{...others}
		/>
	);
};

export function showToast(props: {
	title?: JSX.Element;
	description?: JSX.Element;
	variant?: ToastVariant;
	duration?: number;
	action?: { label: string; onClick: () => void };
}) {
	return ToastPrimitive.toaster.show((data) => (
		<Toast
			toastId={data.toastId}
			variant={props.variant}
			duration={props.duration}
		>
			<div class="grid gap-0.5">
				<Show when={props.title}>
					<ToastTitle>{props.title}</ToastTitle>
				</Show>
				<Show when={props.description}>
					<ToastDescription>{props.description}</ToastDescription>
				</Show>
			</div>
			<Show when={props.action}>
				{(action) => (
					<Button
						size="sm"
						variant="outline"
						onClick={() => {
							action().onClick();
							ToastPrimitive.toaster.dismiss(data.toastId);
						}}
					>
						{action().label}
					</Button>
				)}
			</Show>
			<ToastClose />
		</Toast>
	));
}

export function dismissToast(id: number) {
	ToastPrimitive.toaster.dismiss(id);
}
