import { Toast, ToastComponentProps, useToast } from "heroui-native";
import { CheckCircle2, CircleAlert, Info } from "lucide-react-native";
import { View } from "react-native";
import { toUserFacingMessage } from "@/utils/plainErrorMessage";

/**
 * Consistent toast helpers matching the budget sync toast format.
 * Use for success, error, and info messages. All toasts appear at top.
 */
export function useAppToast() {
  const { toast } = useToast();

  const showSuccess = (title: string, description?: string) => {
    toast.show({
      component: (props: ToastComponentProps) => (
        <Toast
          variant="success"
          placement="top"
          {...props}
          className="flex flex-row rounded-md gap-4 items-center"
        >
          <CheckCircle2 size={20} color="white" className="my-auto" />
          <View className="flex-1">
            <Toast.Title className="text-sm font-medium">{title}</Toast.Title>
            {description ? (
              <Toast.Description className="text-muted-foreground text-xs">
                {description}
              </Toast.Description>
            ) : null}
          </View>
        </Toast>
      ),
    });
  };

  const showError = (title: string, description?: string) => {
    // Every error toast passes through here, so raw server or runtime text never reaches a user.
    const safeTitle = title === "Error" ? "That didn't work" : title;
    const safeDescription = description ? toUserFacingMessage(description) : undefined;
    toast.show({
      // Long enough to read: about 60ms a character, between 5 and 9 seconds.
      duration: Math.min(9000, Math.max(5000, (safeTitle.length + (safeDescription?.length ?? 0)) * 60)),
      component: (props: ToastComponentProps) => (
        <Toast
          variant="danger"
          placement="top"
          {...props}
          className="flex flex-row rounded-xl gap-3 items-start"
        >
          <CircleAlert size={20} color="#F87171" />
          <View className="flex-1">
            <Toast.Title className="text-sm font-semibold">{safeTitle}</Toast.Title>
            {safeDescription ? (
              <Toast.Description className="text-slate-200 text-[13px] leading-[18px] mt-0.5">
                {safeDescription}
              </Toast.Description>
            ) : null}
          </View>
          <Toast.Close />
        </Toast>
      ),
    });
  };

  const showInfo = (title: string, description?: string) => {
    toast.show({
      component: (props: ToastComponentProps) => (
        <Toast
          variant="warning"
          placement="top"
          {...props}
          className="flex flex-row rounded-md gap-4 items-center"
        >
          <Info size={20} color="white" className="my-auto" />
          <View className="flex-1">
            <Toast.Title className="text-sm font-medium">{title}</Toast.Title>
            {description ? (
              <Toast.Description className="text-muted-foreground text-xs">
                {description}
              </Toast.Description>
            ) : null}
          </View>
          <Toast.Close />
        </Toast>
      ),
    });
  };

  return { showSuccess, showError, showInfo };
}
