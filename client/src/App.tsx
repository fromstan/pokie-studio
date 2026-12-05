import {ModalsProvider} from "@mantine/modals";
import {Notifications} from "@mantine/notifications";
import {StudioApiProvider} from "./context/StudioApiProvider";
import {useNativeDisclosureAnchor} from "./hooks/useNativeDisclosureAnchor";
import {StudioRoutes} from "./routes";

export function App() {
    useNativeDisclosureAnchor();
    return (
        <StudioApiProvider>
            <ModalsProvider>
                <Notifications />
                <StudioRoutes />
            </ModalsProvider>
        </StudioApiProvider>
    );
}
