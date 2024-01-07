import { constance_variables } from "./constance_variables";
import logger, { LogType } from "./LoggerUtil";

const sys_token: string = constance_variables.SYSTEM_TOKEN;

export const remove_balance = async (token: string, money: number) => {
    try {
        const response = await fetch(
            "http://localhost:8000/remove_balance_system/",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `${token}`,
                },
                body: JSON.stringify({
                    MONEY: `${money}`,
                    SYSTEM_TOKEN: `${sys_token}`,
                }),
            },
        );
        const resp_json = await response.json();
        if (!response.ok) {
            logger(`${resp_json["message"]}`, LogType.ERROR);
            return false;
        }
        return true;
    } catch (e) {
        logger(`Cannot remove balance ${e}`, LogType.ERROR);
        return false;
    }
};

export const add_balance = async (token: string, money: number) => {
    try {
        const response = await fetch(
            "http://localhost:8000/add_balance_system/",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `${token}`,
                },
                body: JSON.stringify({
                    MONEY: `${money}`,
                    SYSTEM_TOKEN: `${sys_token}`,
                }),
            },
        );
        const resp_json = await response.json();

        if (!response.ok) {
            logger(`${resp_json["message"]}`, LogType.ERROR);
            return false;
        }
        return true;
    } catch (e) {
        logger(`Cannot add balance ${e}`, LogType.ERROR);
        return false;
    }
};
